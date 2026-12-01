import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { WhatsAppService } from '../../../../src/infrastructure/services/whatsapp/whatsapp-service.js'

const mocks = vi.hoisted(() => {
  const handlers = new Map<string, (payload: unknown) => void>()

  const state = {
    creds: {
      registered: false,
      me: undefined as { id: string } | undefined,
    },
    keys: {},
  }

  const socket = {
    ev: {
      on: vi.fn((name: string, handler: (payload: unknown) => void) =>
        handlers.set(name, handler),
      ),
    },
    groupFetchAllParticipating: vi.fn(async () => ({
      '123@g.us': {
        id: '123@g.us',
        subject: 'Meu grupo',
      },
    })),
    sendMessage: vi.fn(),
    end: vi.fn(),
  }

  return {
    handlers,
    state,
    socket,
    save: vi.fn(async () => {}),
    makeSocket: vi.fn(() => socket),
  }
})

vi.mock('baileys', async (importOriginal) => ({
  ...(await importOriginal<typeof import('baileys')>()),
  default: mocks.makeSocket,
  useMultiFileAuthState: vi.fn(async () => ({
    state: mocks.state,
    saveCreds: mocks.save,
  })),
}))

describe('consulta de IDs de grupos', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('const version = [2, 3000, 1056491763]')),
    )
    mocks.handlers.clear()
    mocks.state.creds.registered = false
    mocks.state.creds.me = { id: '5511999999999@s.whatsapp.net' }
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('reutiliza a identidade vinculada mesmo com registered=false e consulta sem enviar mensagens', async () => {
    const listing = WhatsAppService.listGroups('test-auth')

    await vi.advanceTimersByTimeAsync(0)
    mocks.handlers.get('creds.update')?.({})
    mocks.handlers.get('connection.update')?.({ connection: 'open' })
    expect(await listing).toEqual([
      {
        id: '123@g.us',
        name: 'Meu grupo',
      },
    ])
    expect(mocks.save).toHaveBeenCalledTimes(1)
    expect(mocks.socket.sendMessage).not.toHaveBeenCalled()
    expect(mocks.socket.end).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('exige sessão já vinculada sem abrir uma nova conexão', async () => {
    mocks.state.creds.me = undefined
    await expect(WhatsAppService.listGroups('test-auth')).rejects.toThrow(
      'Vincule seu WhatsApp primeiro',
    )
    expect(mocks.makeSocket).not.toHaveBeenCalled()
  })

  it('encerra a conexão quando a consulta falha', async () => {
    mocks.socket.groupFetchAllParticipating.mockRejectedValueOnce(
      new Error('external secret'),
    )

    const listing = WhatsAppService.listGroups('test-auth')

    const rejection = expect(listing).rejects.toThrow(
      'Não foi possível consultar os grupos.',
    )

    await vi.advanceTimersByTimeAsync(0)
    mocks.handlers.get('connection.update')?.({ connection: 'open' })
    await rejection
    expect(mocks.socket.end).toHaveBeenCalledTimes(1)
  })

  it('limita o tempo de conexão e libera os recursos', async () => {
    const listing = WhatsAppService.listGroups('test-auth')

    const rejection = expect(listing).rejects.toThrow('Tempo esgotado')

    await vi.advanceTimersByTimeAsync(30000)
    await rejection
    expect(mocks.socket.end).toHaveBeenCalledTimes(1)
  })

  it('não ignora falhas na persistência das credenciais', async () => {
    mocks.save.mockRejectedValueOnce(new Error('private key'))

    const listing = WhatsAppService.listGroups('test-auth')

    const rejection = expect(listing).rejects.toThrow(
      'Falha ao salvar a sessão',
    )

    await vi.advanceTimersByTimeAsync(0)
    mocks.handlers.get('creds.update')?.({})
    await vi.advanceTimersByTimeAsync(0)
    mocks.handlers.get('connection.update')?.({ connection: 'open' })
    await rejection
    expect(mocks.socket.end).toHaveBeenCalledTimes(1)
  })
})
