import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import qrcode from 'qrcode-terminal'

import { WhatsAppService } from '../../../../src/infrastructure/services/whatsapp/whatsapp-service.js'
import { splitReply } from '../../../../src/infrastructure/services/whatsapp/adapters/reply-chunks.js'

import type { IncomingMessageDto } from '../../../../src/application/dtos/incoming-message-dto.js'
import {
  BOT_REPLY_PREFIX,
  WhatsAppMode,
} from '../../../../src/infrastructure/services/whatsapp/whatsapp-settings.js'

const mocks = vi.hoisted(() => {
  const handlers = new Map<string, (payload: unknown) => void>()

  const state = {
    creds: {},
    keys: {},
  }

  const save = vi.fn(async () => {})

  const socket = {
    user: {
      id: '5511999999999:1@s.whatsapp.net',
      lid: '777:1@lid',
    },
    ev: {
      on: vi.fn((name: string, handler: (payload: unknown) => void) =>
        handlers.set(name, handler),
      ),
      removeAllListeners: vi.fn((name: string) => handlers.delete(name)),
    },
    signalRepository: {
      lidMapping: {
        getPNForLID: vi.fn(async () => '5511999999999@s.whatsapp.net'),
      },
    },
    sendMessage: vi.fn(async () => ({})),
    end: vi.fn(),
  }

  return {
    handlers,
    state,
    save,
    socket,
    makeSocket: vi.fn(() => socket),
    useAuth: vi.fn(async () => ({
      state,
      saveCreds: save,
    })),
  }
})

vi.mock('baileys', async (importOriginal) => ({
  ...(await importOriginal<typeof import('baileys')>()),
  default: mocks.makeSocket,
  useMultiFileAuthState: mocks.useAuth,
}))
vi.mock('qrcode-terminal', () => ({ default: { generate: vi.fn() } }))

const emit = (name: string, payload: unknown) =>
  mocks.handlers.get(name)?.(payload)

describe('ciclo de conexão WhatsApp', () => {
  let client: WhatsAppService

  const receive = vi.fn<(message: IncomingMessageDto) => Promise<void>>(
    async () => {},
  )

  const report = vi.fn()

  it('registra somente chaves retornadas pelos envios, mesmo usando o mesmo número', async () => {
    await client.start()

    const sent = vi.fn()

    for (const [id, text] of [
      ['manual', 'Cadastre uma vaga'],
      ['manual-copy', `${BOT_REPLY_PREFIX}Pergunta copiada`],
    ]) {
      emit('messages.upsert', {
        type: 'notify',
        messages: [
          {
            key: {
              id,
              remoteJid: '5511999999999@s.whatsapp.net',
              fromMe: true,
            },
            message: { conversation: text },
          },
        ],
      })
    }

    await client.pause()
    expect(sent).not.toHaveBeenCalled()
    mocks.socket.sendMessage.mockResolvedValueOnce({
      key: {
        id: 'application-only',
        remoteJid: '5511999999999@s.whatsapp.net',
        fromMe: true,
      },
    })
    await client.send(
      '5511999999999@s.whatsapp.net',
      'Resposta',
      sent
    )

    expect(sent).toHaveBeenCalledExactlyOnceWith({
      id: 'application-only',
      remoteJid: '5511999999999@s.whatsapp.net',
      fromMe: true,
      participant: undefined,
    })
    await client.delete(sent.mock.calls[0]![0])
    expect(mocks.socket.sendMessage).toHaveBeenLastCalledWith(
      '5511999999999@s.whatsapp.net',
      {
        delete: expect.objectContaining({ id: 'application-only' }),
      },
    )
  })

  it('registra cada trecho antes do próximo envio e não usa chaves incompletas', async () => {
    await client.start()

    const sent = vi.fn()

    mocks.socket.sendMessage
      .mockResolvedValueOnce({
        key: {
          id: 'first',
          remoteJid: 'destination',
          fromMe: true,
        },
      })
      .mockRejectedValueOnce(new Error('Offline'))

    await expect(
      client.send(
        'destination',
        'x'.repeat(5000),
        sent
      ),
    ).rejects.toThrow('Offline')
    expect(sent).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: 'first' }),
    )
    mocks.socket.sendMessage.mockResolvedValueOnce({ key: { fromMe: true } })
    await client.send(
      'destination',
      'Sem chave',
      sent
    )
    expect(sent).toHaveBeenCalledTimes(1)
  })

  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('const version = [2, 3000, 1056491763]')),
    )
    mocks.handlers.clear()
    client = new WhatsAppService({
      authDirectory: 'test-auth',
      authorizedPhones: ['5511999999999'],
      mode: WhatsAppMode.Private,
      receive,
      report,
    })
  })

  afterEach(async () => {
    await client.stop()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('carrega sessão persistente, exibe QR sob demanda e salva atualizações de credenciais', async () => {
    await client.start()
    expect(mocks.useAuth).toHaveBeenCalledWith('test-auth')
    expect(mocks.makeSocket).toHaveBeenCalledWith(
      expect.objectContaining({
        auth: mocks.state,
        syncFullHistory: false,
      }),
    )
    expect(qrcode.generate).not.toHaveBeenCalled()
    emit('connection.update', { qr: 'temporary-qr' })
    expect(qrcode.generate).toHaveBeenCalledWith('temporary-qr', {
      small: true,
    })
    emit('creds.update', {})
    await client.stop()
    expect(mocks.save).toHaveBeenCalledTimes(1)
  })

  it('resolve a revisão recomendada com timeout antes de criar o socket e reutiliza a sessão', async () => {
    await client.start()
    expect(fetch).toHaveBeenCalledWith(
      'https://raw.githubusercontent.com/WhiskeySockets/Baileys/master/src/Defaults/index.ts',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    )
    expect(mocks.makeSocket).toHaveBeenCalledWith(
      expect.objectContaining({
        auth: mocks.state,
        version: [2, 3000, 1056491763],
      }),
    )
    expect(report).toHaveBeenCalledWith(
      'Versão do cliente WhatsApp: 2.3000.1056491763 (referência Baileys).',
    )
  })

  it('usa fallback explícito sem vazar o erro quando a consulta falha', async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new Error('token-secreto'))
    await client.start()
    expect(mocks.makeSocket).toHaveBeenCalledWith(
      expect.objectContaining({
        auth: mocks.state,
        version: expect.arrayContaining([2, 3000]),
      }),
    )
    expect(report).toHaveBeenCalledWith(
      'Não foi possível consultar a revisão do WhatsApp. Usando a versão incluída no Baileys.',
    )
    expect(JSON.stringify(report.mock.calls)).not.toContain('token-secreto')
  })

  it.each([
    'const version = [2, 3000, 999999999999999999999999]',
    'conteúdo inválido',
  ])(
    'recusa uma referência de versão inválida sem executá-la (%s)',
    async (source) => {
      vi.mocked(fetch).mockResolvedValueOnce(new Response(source))
      await client.start()
      expect(report).toHaveBeenCalledWith(
        expect.stringContaining('Usando a versão incluída no Baileys'),
      )
      expect(mocks.makeSocket).toHaveBeenCalledTimes(1)
    },
  )

  it('não abre conexão se stop ocorrer durante a consulta de versão', async () => {
    let finish: ((response: Response) => void) | undefined

    vi.mocked(fetch).mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve
        }),
    )

    const starting = client.start()

    await vi.advanceTimersByTimeAsync(0)
    await client.stop()
    finish!(new Response('const version = [2,3000,1056491763]'))
    await starting
    expect(mocks.makeSocket).not.toHaveBeenCalled()
  })

  it('reconecta após perda de conexão, mas não após logout', async () => {
    await client.start()
    emit('connection.update', {
      connection: 'close',
      lastDisconnect: { error: { output: { statusCode: 408 } } },
    })
    await vi.advanceTimersByTimeAsync(1000)
    expect(mocks.makeSocket).toHaveBeenCalledTimes(2)
    emit('connection.update', {
      connection: 'close',
      lastDisconnect: { error: { output: { statusCode: 401 } } },
    })
    await vi.advanceTimersByTimeAsync(30000)
    expect(mocks.makeSocket).toHaveBeenCalledTimes(2)
  })

  it('informa o motivo e o intervalo de reconexão, resetando após conectar', async () => {
    await client.start()
    emit('connection.update', {
      connection: 'close',
      lastDisconnect: {
        error: {
          output: { statusCode: 515 },
          message: 'segredo-do-provedor',
        },
      },
    })
    expect(report).toHaveBeenLastCalledWith(
      'Conexão interrompida (código 515: reinício da conexão solicitado). Tentando reconectar em 1s.',
    )
    expect(JSON.stringify(report.mock.calls)).not.toContain(
      'segredo-do-provedor',
    )
    await vi.advanceTimersByTimeAsync(1000)
    emit('connection.update', {
      connection: 'close',
      lastDisconnect: { error: { output: { statusCode: 408 } } },
    })
    expect(report).toHaveBeenLastCalledWith(
      'Conexão interrompida (código 408: conexão perdida ou tempo esgotado). Tentando reconectar em 2s.',
    )
    await vi.advanceTimersByTimeAsync(2000)
    emit('connection.update', { connection: 'open' })
    expect(report).toHaveBeenLastCalledWith('WhatsApp conectado.')
    emit('connection.update', { connection: 'close' })
    expect(report).toHaveBeenLastCalledWith(
      'Conexão interrompida (motivo não informado). Tentando reconectar em 1s.',
    )
  })

  it('não imprime conteúdo não numérico do código de desconexão nem reconecta após logout', async () => {
    await client.start()
    emit('connection.update', {
      connection: 'close',
      lastDisconnect: { error: { output: { statusCode: 'token-secreto' } } },
    })
    expect(report).toHaveBeenLastCalledWith(
      'Conexão interrompida (motivo não informado). Tentando reconectar em 1s.',
    )
    expect(JSON.stringify(report.mock.calls)).not.toContain('token-secreto')
    await vi.advanceTimersByTimeAsync(1000)
    emit('connection.update', {
      connection: 'close',
      lastDisconnect: { error: { output: { statusCode: 401 } } },
    })
    expect(report).toHaveBeenLastCalledWith(
      expect.stringContaining('código 401: sessão desconectada'),
    )
    await vi.advanceTimersByTimeAsync(30000)
    expect(mocks.makeSocket).toHaveBeenCalledTimes(2)
  })

  it('preserva ordem durante resolução de LID e ignora eventos históricos', async () => {
    await client.start()

    const first = {
      key: {
        id: 'one',
        remoteJid: '123@lid',
      },
      message: { conversation: 'Primeira' },
    }

    const second = {
      key: {
        id: 'two',
        remoteJid: '5511999999999@s.whatsapp.net',
      },
      message: { conversation: 'Segunda' },
    }

    mocks.socket.signalRepository.lidMapping.getPNForLID.mockImplementationOnce(
      async () =>
        new Promise((resolve) =>
          setTimeout(() => resolve('5511999999999@s.whatsapp.net'), 100),
        ),
    )
    emit('messages.upsert', {
      type: 'append',
      messages: [second],
    })
    emit('messages.upsert', {
      type: 'notify',
      messages: [first, second],
    })
    await vi.advanceTimersByTimeAsync(100)
    await client.pause()
    expect(receive.mock.calls.map(([incoming]) => incoming)).toEqual([
      expect.objectContaining({ text: 'Primeira' }),
      expect.objectContaining({ text: 'Segunda' }),
    ])
    emit('messages.upsert', {
      type: 'notify',
      messages: [second],
    })
    expect(receive).toHaveBeenCalledTimes(2)
  })

  it('divide respostas sem perder conteúdo ou cortar um emoji ao meio', () => {
    const text = 'x'.repeat(3499) + '😀' + '\n' + 'y'.repeat(4000)

    const chunks = splitReply(text)

    expect(chunks.join('')).toBe(text)
    expect(chunks.every((chunk) => chunk.length <= 3500)).toBe(true)
    expect(chunks.some((chunk) => /[\uD800-\uDBFF]$/.test(chunk))).toBe(false)
  })

  it('aceita comandos próprios ao vivo, ignora histórico e não processa suas respostas', async () => {
    client = new WhatsAppService({
      authDirectory: 'test-auth',
      authorizedPhones: ['5511999999999'],
      mode: WhatsAppMode.Self,
      receive,
      report,
    })
    await client.start()

    const incoming = {
      key: {
        id: 'self',
        remoteJid: '5511999999999@s.whatsapp.net',
        fromMe: true,
      },
      message: { conversation: 'Quais vagas?' },
    }

    emit('messages.upsert', {
      type: 'append',
      messages: [incoming],
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(receive).not.toHaveBeenCalled()
    emit('messages.upsert', {
      type: 'notify',
      messages: [incoming],
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(receive).toHaveBeenCalledTimes(1)
    await client.send(
      incoming.key.remoteJid,
      'Uma resposta\n' + '😀'.repeat(4000),
    )

    const chunks = mocks.socket.sendMessage.mock.calls as unknown as [
      string,
      { text: string },
    ][]

    expect(chunks.length).toBeGreaterThan(1)

    for (const [destination, content] of chunks) {
      expect(destination).toBe(incoming.key.remoteJid)
      expect(content.text.startsWith(BOT_REPLY_PREFIX)).toBe(true)
      expect(content.text.length).toBeLessThanOrEqual(3500)
      emit('messages.upsert', {
        type: 'notify',
        messages: [
          {
            ...incoming,
            key: {
              ...incoming.key,
              id: 'echo',
            },
            message: { conversation: content.text },
          },
        ],
      })
    }

    await client.pause()
    expect(receive).toHaveBeenCalledTimes(1)
  })

  it('filtra grupos no socket e orienta o uso do prefixo nas confirmações', async () => {
    client = new WhatsAppService({
      authDirectory: 'test-auth',
      authorizedPhones: ['5511999999999'],
      mode: WhatsAppMode.Group,
      groupJid: '123@g.us',
      receive,
      report,
    })
    await client.start()

    const calls = mocks.makeSocket.mock.calls as unknown as [
      {
        shouldIgnoreJid(jid: string): boolean
        emitOwnEvents: boolean
      },
    ][]

    const configuration = calls[0]![0]

    expect(configuration.emitOwnEvents).toBe(false)
    expect(configuration.shouldIgnoreJid('123@g.us')).toBe(false)
    expect(configuration.shouldIgnoreJid('456@g.us')).toBe(true)
    expect(configuration.shouldIgnoreJid('5511999999999@s.whatsapp.net')).toBe(
      true,
    )
    emit('messages.upsert', {
      type: 'notify',
      messages: [
        {
          key: {
            id: 'group',
            remoteJid: '123@g.us',
            fromMe: true,
            participant: '777@lid',
          },
          message: { conversation: '!tracker confirmar ABCDEF' },
        },
      ],
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(receive).toHaveBeenCalledWith(
      expect.objectContaining({
        replyTo: '123@g.us',
        text: 'confirmar ABCDEF',
      }),
    )
    await client.send('123@g.us', 'Para gravar, responda confirmar ABCDEF.')
    expect(mocks.socket.sendMessage).toHaveBeenCalledWith('123@g.us', {
      text: expect.stringContaining('use !tracker'),
    })
  })
})
