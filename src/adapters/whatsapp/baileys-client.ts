import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState,
  type ConnectionState,
  type WAMessage,
  type WASocket,
} from 'baileys'

import pino from 'pino'

import qrcode from 'qrcode-terminal'

import type { IncomingMessage } from '../../application/models.js'

import type { MessageSender } from '../../application/ports.js'

import { authorizeIncoming } from './authorize-incoming.js'

import {
  BOT_REPLY_PREFIX,
  WhatsAppMode,
  type WhatsAppSettings,
} from './whatsapp-settings.js'

interface Options extends WhatsAppSettings {
  authDirectory: string
  receive(message: IncomingMessage): Promise<void>
  report(event: string): void
}

const TERMINAL_DISCONNECTS: number[] = [
  DisconnectReason.loggedOut,
  DisconnectReason.connectionReplaced,
  DisconnectReason.badSession,
  DisconnectReason.forbidden,
]

class BaileysClient implements MessageSender {
  private socket?: WASocket

  private stopped = false

  private accepting = true

  private retryTimer?: NodeJS.Timeout

  private attempts = 0

  private incoming: Promise<void> = Promise.resolve()

  private credentialWrites: Promise<void> = Promise.resolve()

  constructor(private options: Options) {}

  async start(): Promise<void> {
    const { state, saveCreds } = await useMultiFileAuthState(
      this.options.authDirectory,
    )

    if (this.stopped) {
      return
    }

    const socket = makeWASocket({
      auth: state,
      logger: pino({ level: 'silent' }),
      markOnlineOnConnect: false,
      syncFullHistory: false,
      emitOwnEvents: false,
      shouldIgnoreJid: (jid) =>
        this.options.mode === WhatsAppMode.Group
          ? jid !== this.options.groupJid
          : !/@(s\.whatsapp\.net|lid)$/.test(jid),
    })

    this.socket = socket
    socket.ev.on('creds.update', () => {
      this.credentialWrites = this.credentialWrites
        .then(saveCreds)
        .catch(() =>
          this.options.report('Falha ao salvar credenciais do WhatsApp.'))
    })

    socket.ev.on('connection.update', (update) =>
      this.connectionChanged(socket, update))
    socket.ev.on('messages.upsert', ({ messages, type }) => {
      if (type === 'notify' && this.accepting && !this.stopped) {
        this.receiveBatch(socket, messages)
      }
    })
  }

  async send(destination: string, text: string): Promise<void> {
    if (!this.socket || this.stopped) {
      throw new Error('WhatsApp desconectado.')
    }

    for (const chunk of splitReply(text, 3500 - BOT_REPLY_PREFIX.length)) {
      await this.socket.sendMessage(destination, {
        text: `${BOT_REPLY_PREFIX}${chunk}`,
      })
    }
  }

  async pause(): Promise<void> {
    this.accepting = false
    await this.incoming
  }

  async stop(): Promise<void> {
    this.stopped = true
    clearTimeout(this.retryTimer)
    this.socket?.end(undefined)
    await this.credentialWrites
  }

  private receiveBatch(socket: WASocket, messages: WAMessage[]): void {
    for (const message of messages) {
      // Queue before asynchronous LID resolution so events cannot overtake one another.
      this.incoming = this.incoming
        .then(async () => {
          const incoming = await authorizeIncoming(message, {
            ...this.options,
            ownJid: socket.user?.id,
            ownLid: socket.user?.lid,
            resolveLid: (jid) =>
              socket.signalRepository.lidMapping.getPNForLID(jid),
          })

          if (incoming && !this.stopped) {
            await this.options.receive(incoming)
          }
        })
        .catch(() =>
          this.options.report('Falha ao processar evento do WhatsApp.'))
    }
  }

  private connectionChanged(
    socket: WASocket,
    update: Partial<ConnectionState>,
  ): void {
    if (update.qr && !this.stopped) {
      this.options.report(
        'Escaneie o QR code com a conta configurada para o bot em Aparelhos conectados.',
      )
      qrcode.generate(update.qr, { small: true })
    }

    if (update.connection === 'open') {
      this.attempts = 0
      this.options.report('WhatsApp conectado.')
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

    if (this.stopped) {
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
      this.options.report(
        'Sessão encerrada ou inválida. Pare o bot e refaça o vínculo conforme o README.',
      )

      return
    }

    this.scheduleReconnect()
  }

  private scheduleReconnect(): void {
    const delay = Math.min(30000, 1000 * 2 ** Math.min(this.attempts++, 5))

    this.options.report('Conexão interrompida. Tentando reconectar.')
    clearTimeout(this.retryTimer)
    this.retryTimer = setTimeout(() => {
      void this.credentialWrites
        .then(() => this.start())
        .catch(() =>
          this.options.report('Falha ao reconectar. Reinicie o bot.'))
    }, delay)
  }
}

function splitReply(text: string, limit = 3500): string[] {
  const chunks: string[] = []

  for (let start = 0; start < text.length;) {
    let end = Math.min(start + limit, text.length)

    const newline = text.lastIndexOf('\n', end - 1)

    if (end < text.length && newline > start) {
      end = newline + 1
    }

    if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1]!)) {
      end--
    }

    chunks.push(text.slice(start, end))
    start = end
  }

  return chunks
}

export { BaileysClient, splitReply }
