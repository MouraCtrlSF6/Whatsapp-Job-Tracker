import { describe, expect, it, vi } from 'vitest'

import { ConversationHandler } from '../../../src/application/handlers/conversation/conversation-handler.js'

import { job } from '../../support/fakes.js'

import { DependencyInjection } from '../../../src/api/configuration/dependency-injection.js'

import { IConversationHandler } from '../../../src/application/handlers/conversation/iconversation-handler.js'

import { IReadJobsHandler } from '../../../src/application/handlers/read-jobs/iread-jobs-handler.js'

import { ICountJobsHandler } from '../../../src/application/handlers/count-jobs/icount-jobs-handler.js'

import { IPrepareCreateProposalHandler } from '../../../src/application/handlers/prepare-create-proposal/iprepare-create-proposal-handler.js'

import { IGetPendingProposalHandler } from '../../../src/application/handlers/get-pending-proposal/iget-pending-proposal-handler.js'

import { IMessageProcessor } from '../../../src/application/service/message-processor/imessage-processor.js'
import { ICacheService } from '../../../src/infrastructure/services/cache/icache-service.js'
import { MemcachedService } from '../../../src/infrastructure/services/cache/memcached-service.js'

import { IWhatsAppService } from '../../../src/infrastructure/services/whatsapp/iwhatsapp-service.js'

import { WhatsAppService } from '../../../src/infrastructure/services/whatsapp/whatsapp-service.js'

import { SqliteState } from '../../../src/infrastructure/persistence/sqlite/sqlite-state.js'

import { RandomCodeGenerator } from '../../../src/shared-kernel/system-services.js'

import { readConfig } from '../../../src/shared-kernel/config.js'

import { beforeEach, afterEach } from 'vitest'

const injectedSheets = vi.hoisted(() => ({
  construct: vi.fn(),
  tables: new Map<string, string[][]>(),
  values: vi.fn(async (range: string) => {
    const title = range.split("'")[1]!

    return structuredClone(injectedSheets.tables.get(title)!)
  }),
  append: vi.fn(async (range: string, rows: string[][]) => {
    injectedSheets.tables.get(range.split("'")[1]!)!.push(...rows)
  }),
  update: vi.fn(async () => {}),
}))

vi.mock(
  '../../../src/infrastructure/services/spreadsheets/spreadsheets-service.js',
  () => ({
    SpreadsheetsService: class {
      constructor() {
        injectedSheets.construct()
      }

      values = injectedSheets.values

      append = injectedSheets.append

      update = injectedSheets.update
    },
  }),
)

const constructProposals = vi.hoisted(() => vi.fn())

vi.mock(
  '../../../src/infrastructure/repositories/change-proposal-repository.js',
  async () => {
    const { MemoryChangeProposalRepository } =
      await import('../../support/memory-change-proposal-repository.js')

    return {
      ChangeProposalRepository: class extends MemoryChangeProposalRepository {
        constructor(cache: ICacheService, environment: string) {
          super()
          constructProposals(cache, environment)
        }
      },
    }
  },
)

function injectionConfiguration() {
  return {
    ...readConfig({
      OPENAI_API_KEY: 'test-key',
      OPENAI_MODEL: 'test-model',
      AUTHORIZED_PHONE: '5511999999999',
      GOOGLE_SPREADSHEET_ID: 'test-sheet',
    }),
    databasePath: ':memory:',
  }
}

describe('composição por contratos abstratos', () => {
  beforeEach(() => {
    constructProposals.mockClear()
    injectedSheets.construct.mockReset()
    injectedSheets.values.mockClear()
    injectedSheets.append.mockClear()
    injectedSheets.update.mockClear()
    injectedSheets.tables.clear()
    injectedSheets.tables.set('CandidaturasV2', [
      [
        'APPLICATION_ID',
        'EXTERNAL_ID',
        'TITLE',
        'REGION',
        'COMPANY',
        'CONSULTANCY',
        'STATUS',
        'LINK',
      ],
    ])
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('resolve contratos com inferência, reutiliza instâncias e isola containers', async () => {
    const first = new DependencyInjection(injectionConfiguration())

    const second = new DependencyInjection(injectionConfiguration())

    try {
      expect(injectedSheets.construct).not.toHaveBeenCalled()

      const reader: IReadJobsHandler = first.getInstance(IReadJobsHandler)

      expect(reader).toBeInstanceOf(IReadJobsHandler)
      expect(first.getInstance<IReadJobsHandler>(IReadJobsHandler)).toBe(reader)
      expect(second.getInstance(IReadJobsHandler)).not.toBe(reader)
      expect(first.getInstance(ICountJobsHandler)).toBe(
        first.getInstance(ICountJobsHandler),
      )

      const conversation: IConversationHandler =
        first.getInstance(IConversationHandler)

      expect(conversation).toBeInstanceOf(IConversationHandler)

      const count = await first.getInstance(ICountJobsHandler).handle()

      expect(count).toBe(0)
      expect(injectedSheets.construct).toHaveBeenCalledTimes(2)
      expect(first.getInstance(IMessageProcessor)).toBeInstanceOf(
        IMessageProcessor,
      )
      expect(first.getInstance(IWhatsAppService)).toBeInstanceOf(
        IWhatsAppService,
      )
      expect(() => first.getInstance(ConversationHandler)).toThrow(
        'Contrato não registrado',
      )
    } finally {
      first.dispose()
      second.dispose()
    }
  })

  it('recusa contrato ausente e detecta ciclos sem registrar uma instância incompleta', () => {
    abstract class Missing {
      abstract handle(): void
    }

    const container = new DependencyInjection(injectionConfiguration())

    expect(() => container.getInstance(Missing)).toThrow(
      'Contrato não registrado',
    )
    injectedSheets.construct.mockImplementationOnce(() =>
      container.getInstance(IReadJobsHandler),
    )

    try {
      expect(() => container.getInstance(IReadJobsHandler)).toThrow(
        'Dependência circular',
      )
      expect(container.getInstance(IReadJobsHandler)).toBeInstanceOf(
        IReadJobsHandler,
      )
    } finally {
      container.dispose()
    }
  })

  it('reutiliza o serviço de cache e só encerra instâncias resolvidas', () => {
    const close = vi.spyOn(MemcachedService.prototype, 'close')
    const unused = new DependencyInjection(injectionConfiguration())

    unused.dispose()
    expect(close).not.toHaveBeenCalled()

    const container = new DependencyInjection(injectionConfiguration())

    try {
      const cache = container.getInstance(ICacheService)

      expect(cache).toBeInstanceOf(MemcachedService)
      expect(container.getInstance(ICacheService)).toBe(cache)
    } finally {
      container.dispose()
      container.dispose()
    }

    expect(close).toHaveBeenCalledTimes(1)
  })

  it('compartilha persistência, confirma e deduplica usando os handlers montados', async () => {
    const closeHistory = vi.spyOn(SqliteState.prototype, 'close')

    const closeCache = vi.spyOn(MemcachedService.prototype, 'close')

    const remember = vi.spyOn(SqliteState.prototype, 'remember')

    const send = vi.spyOn(WhatsAppService.prototype, 'send').mockResolvedValue()

    const container = new DependencyInjection(injectionConfiguration())

    try {
      const proposalHandler = container.getInstance(
        IPrepareCreateProposalHandler,
      )
      const pendingHandler = container.getInstance(IGetPendingProposalHandler)

      await proposalHandler.handle({ conversationId: 'owner', job })

      const code = (await pendingHandler.handle('owner'))[0]!.code

      expect(constructProposals).toHaveBeenCalledExactlyOnceWith(
        container.getInstance(ICacheService),
        injectionConfiguration().cacheEnvironment,
      )

      expect(code).toMatch(/^[A-F0-9]{6}$/)

      const processor = container.getInstance(IMessageProcessor)

      const message = {
        id: 'di-confirm',
        replyTo: 'owner',
        text: 'confirmar ' + code,
      }

      await processor.enqueue(message)
      await processor.enqueue(message)
      await processor.drain()
      expect(injectedSheets.append).toHaveBeenCalledTimes(1)
      expect(remember).toHaveBeenCalledTimes(1)
      expect(send).toHaveBeenCalledTimes(2)
      expect(send).toHaveBeenLastCalledWith(
        'owner',
        expect.stringContaining('Gravação verificada'),
        expect.any(Function),
      )
      expect(await pendingHandler.handle('owner')).toEqual([])
    } finally {
      container.dispose()
      container.dispose()
    }

    expect(closeHistory).toHaveBeenCalledTimes(1)
    expect(closeCache).toHaveBeenCalledTimes(1)
    expect(closeHistory.mock.invocationCallOrder[0]).toBeLessThan(
      closeCache.mock.invocationCallOrder[0]!,
    )
    expect(() => container.getInstance(IReadJobsHandler)).toThrow('encerrado')
  })

  it('libera somente recursos adquiridos quando a construção falha', () => {
    const closeHistory = vi.spyOn(SqliteState.prototype, 'close')

    const closeCache = vi.spyOn(MemcachedService.prototype, 'close')

    const container = new DependencyInjection(injectionConfiguration())

    injectedSheets.construct.mockImplementationOnce(() => {
      throw new Error('falha simulada')
    })

    try {
      expect(() => container.getInstance(IMessageProcessor)).toThrow(
        'falha simulada',
      )
    } finally {
      container.dispose()
    }

    expect(closeHistory).toHaveBeenCalledTimes(1)
    expect(closeCache).not.toHaveBeenCalled()

    const unused = new DependencyInjection(injectionConfiguration())

    unused.dispose()
    expect(closeHistory).toHaveBeenCalledTimes(1)
    expect(injectedSheets.construct).toHaveBeenCalledTimes(1)
  })

  it('tenta fechar os demais recursos mesmo se um encerramento falhar', () => {
    const closeHistory = vi.spyOn(SqliteState.prototype, 'close')

    const originalClose = MemcachedService.prototype.close

    vi.spyOn(MemcachedService.prototype, 'close').mockImplementation(function (
      this: MemcachedService,
    ) {
      originalClose.call(this)

      throw new Error('falha simulada')
    })

    const container = new DependencyInjection(injectionConfiguration())

    container.getInstance(IMessageProcessor)
    expect(() => container.dispose()).toThrow('Falha ao encerrar recursos')
    expect(closeHistory).toHaveBeenCalledTimes(1)
    expect(() => container.dispose()).not.toThrow()
  })

  it('mantém o formato criptográfico do gerador de códigos', () => {
    const generator = new RandomCodeGenerator()

    expect(generator.next()).toMatch(/^[A-F0-9]{6}$/)
  })
})
