import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import qrcode from 'qrcode-terminal'

import {
  BaileysClient,
  splitReply,
} from '../../src/adapters/whatsapp/baileys-client.js'

import type { IncomingMessage } from '../../src/application/models.js'

const mocks = vi.hoisted(() => {
  const handlers = new Map<string, (payload: unknown) => void>()

  const state = {
    creds: {},
    keys: {},
  }

  const save = vi.fn(async () => {})

  const socket = {
    ev: {
      on: vi.fn((name: string, handler: (payload: unknown) => void) =>
        handlers.set(name, handler)),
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
  let client: BaileysClient

  const receive = vi.fn<(message: IncomingMessage) => Promise<void>>(
    async () => {},
  )

  const report = vi.fn()

  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    mocks.handlers.clear()
    client = new BaileysClient({
      authDirectory: 'test-auth',
      authorizedPhone: '5511999999999',
      receive,
      report,
    })
  })

  afterEach(async () => {
    await client.stop()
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
          setTimeout(() => resolve('5511999999999@s.whatsapp.net'), 100)),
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
})
