import { BusinessError } from '../../src/domain/errors.js'
import { Bot } from '../../src/api/bot.js'
import * as configuration from '../../src/shared-kernel/config.js'
import * as processLock from '../../src/shared-kernel/process-lock.js'

import { describe, expect, it, vi } from 'vitest'

import { ProcessMessageService } from '../../src/application/service/message-processor/process-message-service.js'

import { DependencyInjection } from '../../src/api/configuration/dependency-injection.js'

import { WhatsAppService } from '../../src/infrastructure/services/whatsapp/whatsapp-service.js'

import { SqliteState } from '../../src/infrastructure/persistence/sqlite/sqlite-state.js'

import { SqliteChangeProposalRepository } from '../../src/infrastructure/repositories/sqlite/sqlite-change-proposal-repository.js'

import { readConfig } from '../../src/shared-kernel/config.js'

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
  '../../src/infrastructure/services/spreadsheets/spreadsheets-service.js',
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

describe('Bot', () => {
  beforeEach(() => {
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

  describe('ciclo de vida do Bot', () => {
    beforeEach(() => {
      vi.spyOn(configuration, 'loadConfiguration').mockReturnValue(
        injectionConfiguration(),
      )
      vi.spyOn(console, 'info').mockImplementation(() => {})
    })

    it('verifica os registros antes de conectar e encerra os recursos na ordem correta', async () => {
      const unlock = vi.fn()

      vi.spyOn(processLock, 'acquireProcessLock').mockReturnValue(unlock)

      const start = vi
        .spyOn(WhatsAppService.prototype, 'start')
        .mockResolvedValue()

      const pause = vi
        .spyOn(WhatsAppService.prototype, 'pause')
        .mockResolvedValue()

      const stop = vi
        .spyOn(WhatsAppService.prototype, 'stop')
        .mockResolvedValue()

      const drain = vi.spyOn(ProcessMessageService.prototype, 'drain')

      const dispose = vi.spyOn(DependencyInjection.prototype, 'dispose')

      const signalCount = process.listenerCount('SIGTERM')

      const bot = new Bot()

      try {
        await bot.start()
        expect(injectedSheets.values.mock.invocationCallOrder[0]).toBeLessThan(
          start.mock.invocationCallOrder[0]!,
        )
        expect(process.listenerCount('SIGTERM')).toBe(signalCount + 1)
        await expect(bot.start()).rejects.toThrow('já foi iniciada')
      } finally {
        await bot.stop()
      }

      await bot.stop()
      expect(pause).toHaveBeenCalledTimes(1)
      expect(drain).toHaveBeenCalledTimes(1)
      expect(stop).toHaveBeenCalledTimes(1)
      expect(dispose).toHaveBeenCalledTimes(1)
      expect(unlock).toHaveBeenCalledTimes(1)

      const calls = [pause, drain, stop, dispose, unlock].map(
        (mock) => mock.mock.invocationCallOrder[0]!,
      )

      expect(calls).toEqual([...calls].sort((a, b) => a - b))
      expect(process.listenerCount('SIGTERM')).toBe(signalCount)
    })

    it('libera persistência, conexão e lock se o início do WhatsApp falhar', async () => {
      const unlock = vi.fn()

      vi.spyOn(processLock, 'acquireProcessLock').mockReturnValue(unlock)
      vi.spyOn(WhatsAppService.prototype, 'start').mockRejectedValue(
        new Error('erro do provedor'),
      )

      const stop = vi
        .spyOn(WhatsAppService.prototype, 'stop')
        .mockResolvedValue()

      const closeHistory = vi.spyOn(SqliteState.prototype, 'close')

      const closeProposals = vi.spyOn(
        SqliteChangeProposalRepository.prototype,
        'close',
      )

      const signalCount = process.listenerCount('SIGTERM')

      await expect(new Bot().start()).rejects.toThrow('Falha ao iniciar.')
      expect(stop).toHaveBeenCalledTimes(1)
      expect(closeHistory).toHaveBeenCalledTimes(1)
      expect(closeProposals).toHaveBeenCalledTimes(1)
      expect(unlock).toHaveBeenCalledTimes(1)
      expect(process.listenerCount('SIGTERM')).toBe(signalCount)
    })

    it('libera o lock mesmo quando a conexão falha ao encerrar', async () => {
      const unlock = vi.fn()

      vi.spyOn(processLock, 'acquireProcessLock').mockReturnValue(unlock)
      vi.spyOn(WhatsAppService.prototype, 'start').mockResolvedValue()
      vi.spyOn(WhatsAppService.prototype, 'pause').mockResolvedValue()
      vi.spyOn(WhatsAppService.prototype, 'stop').mockRejectedValue(
        new Error('falha ao encerrar'),
      )

      const bot = new Bot()

      await bot.start()

      await expect(bot.stop()).rejects.toThrow('falha ao encerrar')
      expect(unlock).toHaveBeenCalledTimes(1)
    })

    it('informa a falha de validação da planilha sem conectar e libera o lock', async () => {
      const unlock = vi.fn()

      vi.spyOn(processLock, 'acquireProcessLock').mockReturnValue(unlock)

      const start = vi
        .spyOn(WhatsAppService.prototype, 'start')
        .mockResolvedValue()

      const error = new BusinessError(
        'IDs ausentes nas linhas 5, 14, 38 da aba Painel.',
      )

      injectedSheets.values.mockRejectedValueOnce(error)
      await expect(new Bot().start()).rejects.toBe(error)
      expect(start).not.toHaveBeenCalled()
      expect(unlock).toHaveBeenCalledTimes(1)
    })

    it('libera o lock sem conectar quando a verificação inicial falha', async () => {
      const unlock = vi.fn()

      vi.spyOn(processLock, 'acquireProcessLock').mockReturnValue(unlock)

      const start = vi
        .spyOn(WhatsAppService.prototype, 'start')
        .mockResolvedValue()

      injectedSheets.values.mockRejectedValueOnce(new Error('falha de leitura'))
      await expect(new Bot().start()).rejects.toThrow('Falha ao iniciar.')
      expect(start).not.toHaveBeenCalled()
      expect(unlock).toHaveBeenCalledTimes(1)
    })
  })
})
