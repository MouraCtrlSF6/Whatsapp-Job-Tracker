import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState,
  type ConnectionState,
  type WAMessage,
  type WASocket,
} from 'baileys'
import {
  groupSummariesFromWhatsApp,
  type GroupSummary,
} from './adapters/group-summaries-from-whatsapp.js'
import { splitReply } from './adapters/reply-chunks.js'

import pino from 'pino'

import qrcode from 'qrcode-terminal'

import type { IncomingMessageDto } from '../../../application/dtos/incoming-message-dto.js'
import type { SentMessageKey } from '../../../application/dtos/registration-metadata.js'

import { IWhatsAppService } from './iwhatsapp-service.js'

import { authorizeIncoming } from './authorize-incoming.js'
import { resolveWhatsAppVersion } from './whatsapp-version.js'

import {
  BOT_REPLY_PREFIX,
  GROUP_COMMAND_PREFIX,
  WhatsAppMode,
  type WhatsAppSettings,
} from './whatsapp-settings.js'

interface Options extends WhatsAppSettings {
  authDirectory: string
  receive(message: IncomingMessageDto): Promise<void>
  report(event: string): void
}

type SaveCredentials = () => Promise<void>

type CredentialFlush = () => Promise<boolean>

const TERMINAL_DISCONNECTS: number[] = [
  DisconnectReason.loggedOut,
  DisconnectReason.connectionReplaced,
  DisconnectReason.badSession,
  DisconnectReason.forbidden,
]

const DISCONNECT_DESCRIPTIONS: Readonly<Record<number, string>> = Object.freeze(
  {
    405: 'cliente recusado; possível versão desatualizada',
    [DisconnectReason.connectionClosed]: 'conexão fechada',
    [DisconnectReason.connectionLost]: 'conexão perdida ou tempo esgotado',
    [DisconnectReason.connectionReplaced]: 'conexão substituída',
    [DisconnectReason.loggedOut]: 'sessão desconectada',
    [DisconnectReason.badSession]: 'sessão inválida',
    [DisconnectReason.restartRequired]: 'reinício da conexão solicitado',
    [DisconnectReason.multideviceMismatch]:
      'incompatibilidade de sessão multidispositivo',
    [DisconnectReason.forbidden]: 'acesso recusado',
    [DisconnectReason.unavailableService]: 'serviço indisponível',
  },
)

function describeDisconnect(status: unknown): string {
  if (typeof status !== 'number' || !Number.isSafeInteger(status)) {
    return 'motivo não informado'
  }

  const description = DISCONNECT_DESCRIPTIONS[status] ?? 'motivo desconhecido'

  return `código ${status}: ${description}`
}

class WhatsAppService extends IWhatsAppService {
  private _socket?: WASocket

  private _stopped = false

  private _accepting = true

  private _retryTimer?: NodeJS.Timeout

  private _attempts = 0

  private _incoming: Promise<void> = Promise.resolve()

  private _credentialWrites: Promise<void> = Promise.resolve()

  constructor(private readonly _options: Options) {
    super()
  }

  static async listGroups(authDirectory: string): Promise<GroupSummary[]> {
    const { state, saveCreds } = await this.linkedSession(authDirectory)

    const version = await resolveWhatsAppVersion(() => {})

    const socket = makeWASocket({
      version,
      auth: state,
      logger: pino({ level: 'silent' }),
      markOnlineOnConnect: false,
      syncFullHistory: false,
      emitOwnEvents: false,
      shouldIgnoreJid: () => true,
    })

    const finishCredentials = this.groupCredentialWrites(socket, saveCreds)

    let groups: GroupSummary[]

    let credentialWriteFailed: boolean

    try {
      groups = await this.waitForGroups(socket)
    } finally {
      socket.end(undefined)
      credentialWriteFailed = await finishCredentials()
    }

    if (credentialWriteFailed) {
      throw new Error('Falha ao salvar a sessão do WhatsApp.')
    }

    return groups
  }

  private static async linkedSession(authDirectory: string) {
    const session = await useMultiFileAuthState(authDirectory)

    if (!session.state.creds.me?.id) {
      throw new Error(
        'Vincule seu WhatsApp primeiro com WHATSAPP_MODE=self e npm run dev.',
      )
    }

    return session
  }

  async start(): Promise<void> {
    const { state, saveCreds } = await useMultiFileAuthState(
      this._options.authDirectory,
    )

    if (this._stopped) {
      return
    }

    const version = await resolveWhatsAppVersion(this._options.report)

    if (this._stopped) {
      return
    }

    const socket = makeWASocket({
      version,
      auth: state,
      logger: pino({ level: 'silent' }),
      markOnlineOnConnect: false,
      syncFullHistory: false,
      emitOwnEvents: false,
      shouldIgnoreJid: (jid) => this.shouldIgnoreJid(jid),
    })

    this._socket = socket
    this.registerEvents(socket, saveCreds)
  }

  private shouldIgnoreJid(jid: string): boolean {
    if (this._options.mode === WhatsAppMode.Group) {
      return jid !== this._options.groupJid
    }

    return !/@(s\.whatsapp\.net|lid)$/.test(jid)
  }

  private registerEvents(
    socket: WASocket,
    saveCreds: () => Promise<void>,
  ): void {
    socket.ev.on('creds.update', () => {
      this._credentialWrites = this._credentialWrites
        .then(saveCreds)
        .catch(() =>
          this._options.report('Falha ao salvar credenciais do WhatsApp.'),
        )
    })

    socket.ev.on('connection.update', (update) =>
      this.connectionChanged(socket, update),
    )
    socket.ev.on('messages.upsert', ({ messages, type }) =>
      this.messagesChanged(
        socket,
        messages,
        type
      ),
    )
  }

  private messagesChanged(
    socket: WASocket,
    messages: WAMessage[],
    type: string,
  ): void {
    if (type === 'notify' && this._accepting && !this._stopped) {
      this.receiveBatch(socket, messages)
    }
  }

  async send(
    destination: string,
    text: string,
    sent?: (key: SentMessageKey) => void,
  ): Promise<void> {
    if (!this._socket || this._stopped) {
      throw new Error('WhatsApp desconectado.')
    }

    const reply =
      this._options.mode === WhatsAppMode.Group
        ? `${text}\n\nNo grupo, use ${GROUP_COMMAND_PREFIX} antes do comando.`
        : text

    for (const chunk of splitReply(reply, 3500 - BOT_REPLY_PREFIX.length)) {
      const message = await this._socket.sendMessage(destination, {
        text: `${BOT_REPLY_PREFIX}${chunk}`,
      })

      this.recordSent(
        destination,
        message,
        sent
      )
    }
  }

  async delete(key: SentMessageKey): Promise<void> {
    if (!this._socket || this._stopped) {
      throw new Error('WhatsApp desconectado.')
    }

    await this._socket.sendMessage(key.remoteJid, { delete: key })
  }

  private recordSent(
    destination: string,
    message: WAMessage | undefined,
    sent?: (key: SentMessageKey) => void,
  ): void {
    const key = message?.key

    if (!key?.id || key.remoteJid !== destination || key.fromMe !== true) {
      return
    }

    try {
      sent?.({
        id: key.id,
        remoteJid: destination,
        fromMe: true,
        participant: key.participant ?? undefined,
      })
    } catch {
      this._options.report('Falha ao registrar referência de resposta do bot.')
    }
  }

  async pause(): Promise<void> {
    this._accepting = false
    await this._incoming
  }

  async stop(): Promise<void> {
    this._stopped = true
    clearTimeout(this._retryTimer)
    this._socket?.end(undefined)
    await this._credentialWrites
  }

  private receiveBatch(socket: WASocket, messages: WAMessage[]): void {
    for (const message of messages) {
      // Queue before asynchronous LID resolution so events cannot overtake one another.
      this._incoming = this._incoming
        .then(() => this.receiveMessage(socket, message))
        .catch(() =>
          this._options.report('Falha ao processar evento do WhatsApp.'),
        )
    }
  }

  private async receiveMessage(
    socket: WASocket,
    message: WAMessage,
  ): Promise<void> {
    const incoming = await authorizeIncoming(message, {
      ...this._options,
      ownJid: socket.user?.id,
      ownLid: socket.user?.lid,
      resolveLid: (jid) => socket.signalRepository.lidMapping.getPNForLID(jid),
    })

    if (incoming && !this._stopped) {
      await this._options.receive(incoming)
    }
  }

  private connectionChanged(
    socket: WASocket,
    update: Partial<ConnectionState>,
  ): void {
    if (update.qr && !this._stopped) {
      this._options.report(
        'Escaneie o QR code com a conta configurada para o bot em Aparelhos conectados.',
      )
      qrcode.generate(update.qr, { small: true })
    }

    if (update.connection === 'open') {
      this._attempts = 0
      this._options.report('WhatsApp conectado.')
    }

    if (update.connection === 'close') {
      this.disconnected(socket, update)
    }
  }

  private disconnected(
    socket: WASocket,
    update: Partial<ConnectionState>,
  ): void {
    socket.ev.removeAllListeners('messages.upsert')
    socket.ev.removeAllListeners('connection.update')
    socket.ev.removeAllListeners('creds.update')

    if (this._stopped) {
      return
    }

    const status = (
      update.lastDisconnect?.error as
        | {
          output?: {
            statusCode?: number
          }
        }
        | undefined
    )?.output?.statusCode

    if (TERMINAL_DISCONNECTS.includes(status ?? 0)) {
      this._options.report(
        `Sessão encerrada ou inválida (${describeDisconnect(status)}). Pare o bot e refaça o vínculo conforme o README.`,
      )

      return
    }

    this.scheduleReconnect(status)
  }

  private scheduleReconnect(status: number | undefined): void {
    const delay = Math.min(30000, 1000 * 2 ** Math.min(this._attempts++, 5))

    this._options.report(
      `Conexão interrompida (${describeDisconnect(status)}). Tentando reconectar em ${delay / 1000}s.`,
    )
    clearTimeout(this._retryTimer)
    this._retryTimer = setTimeout(() => {
      void this._credentialWrites
        .then(() => this.start())
        .catch(() =>
          this._options.report('Falha ao reconectar. Reinicie o bot.'),
        )
    }, delay)
  }

  private static async waitForGroups(
    socket: WASocket,
  ): Promise<GroupSummary[]> {
    let timeout: ReturnType<typeof setTimeout> | undefined

    try {
      return await new Promise<GroupSummary[]>((resolve, reject) => {
        timeout = setTimeout(
          () => reject(new Error('Tempo esgotado ao consultar grupos.')),
          30000,
        )
        socket.ev.on('connection.update', (update) =>
          this.groupConnectionChanged(
            socket,
            update,
            resolve,
            reject
          ),
        )
      })
    } finally {
      clearTimeout(timeout)
    }
  }

  private static groupCredentialWrites(
    socket: WASocket,
    saveCreds: SaveCredentials,
  ): CredentialFlush {
    let writes = Promise.resolve()

    let failed = false

    socket.ev.on('creds.update', () => {
      writes = writes.then(saveCreds).catch(() => {
        failed = true
      })
    })

    return async () => {
      await writes

      return failed
    }
  }

  private static groupConnectionChanged(
    socket: WASocket,
    update: Partial<ConnectionState>,
    resolve: (groups: GroupSummary[]) => void,
    reject: (error: Error) => void,
  ): void {
    if (update.connection === 'close') {
      reject(
        new Error(
          'Conexão encerrada. Confira o vínculo do WhatsApp e tente novamente.',
        ),
      )

      return
    }

    if (update.connection === 'open') {
      this.fetchGroups(
        socket,
        resolve,
        reject
      )
    }
  }

  private static fetchGroups(
    socket: WASocket,
    resolve: (groups: GroupSummary[]) => void,
    reject: (error: Error) => void,
  ): void {
    void socket
      .groupFetchAllParticipating()
      .then((groups) => resolve(groupSummariesFromWhatsApp(groups)))
      .catch(() => reject(new Error('Não foi possível consultar os grupos.')))
  }
}

export { WhatsAppService }
