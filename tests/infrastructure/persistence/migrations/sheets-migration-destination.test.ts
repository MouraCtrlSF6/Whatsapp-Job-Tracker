import { LOCALIZED_APPLICATION_HEADERS } from '../../../../src/infrastructure/repositories/sheets/adapters/application-headers.js'
import { describe, expect, it } from 'vitest'
import { SheetsMigrationDestination } from '../../../../src/infrastructure/persistence/migrations/sheets-migration-destination.js'
import { buildMigration } from '../../../../src/infrastructure/persistence/migrations/migration-plan.js'
import {
  APPLICATION_HEADERS,
  applicationToRow,
} from '../../../../src/infrastructure/repositories/sheets/adapters/application-row.js'
import { JobApplicationFactory } from '../../../../src/domain/job-applications/factories/job-application-factory.js'
import { migrationSource } from '../../../support/fakes.js'
import { MemorySpreadsheets } from '../../../support/memory-spreadsheets.js'
describe('SheetsMigrationDestination', () => {
  it('aceita destino ausente ou parcial compatível e recusa alterações externas', async () => {
    const service = new MemorySpreadsheets()

    const destination = new SheetsMigrationDestination(
      service,
      'CandidaturasV2',
    )

    const plan = buildMigration(migrationSource(), 'test')

    await expect(destination.validate(plan)).resolves.toBeUndefined()

    const row = applicationToRow(
      JobApplicationFactory.rehydrate(plan.entries[0]!.application),
    )

    service.tables.set('CandidaturasV2', [[...APPLICATION_HEADERS], row])
    await expect(destination.validate(plan)).resolves.toBeUndefined()
    service.tables.get('CandidaturasV2')![1]![2] = 'Modificado fora da migração'
    await expect(destination.validate(plan)).rejects.toThrow('incompatíveis')
    expect(service.append).not.toHaveBeenCalled()
    expect(service.update).not.toHaveBeenCalled()
  })
  it('recusa cabeçalhos e IDs duplicados ou desconhecidos sem sobrescrever', async () => {
    const service = new MemorySpreadsheets()

    const destination = new SheetsMigrationDestination(
      service,
      'CandidaturasV2',
    )

    const plan = buildMigration(migrationSource(), 'test')

    service.tables.set('CandidaturasV2', [['Outro formato']])
    await expect(destination.validate(plan)).rejects.toThrow(/cabeçalhos/i)

    const row = applicationToRow(
      JobApplicationFactory.rehydrate(plan.entries[0]!.application),
    )

    service.tables.set('CandidaturasV2', [[...APPLICATION_HEADERS], row, row])
    await expect(destination.validate(plan)).rejects.toThrow('incompatíveis')
    service.tables.set('CandidaturasV2', [
      [...APPLICATION_HEADERS],
      ['unknown', ...row.slice(1)],
    ])
    await expect(destination.validate(plan)).rejects.toThrow('incompatíveis')
  })
})

describe('destino com cabeçalhos e valores adaptados', () => {
  it.each([false, true])(
    'valida e inicializa sem reescrever destino existente (decorado: %s)',
    async (decorated) => {
      const service = new MemorySpreadsheets()

      const plan = buildMigration(migrationSource(), 'test')

      const row = applicationToRow(
        JobApplicationFactory.rehydrate(plan.entries[0]!.application),
      )

      if (!decorated) {
        row[3] = 'Brasil'
        row[5] = 'Não'
        row[6] = 'Pendente'
      }

      const headers = LOCALIZED_APPLICATION_HEADERS.map(
        (header) => ' ' + header.normalize('NFD').toLowerCase() + ' ',
      )

      const rows = [headers, row]

      const before = structuredClone(rows)

      service.tables.set('Painel', rows)

      const destination = new SheetsMigrationDestination(service, 'Painel')

      await destination.validate(plan)
      await destination.initialize()
      expect(rows).toEqual(before)
      expect(service.ensureSheet).not.toHaveBeenCalled()
      expect(service.update).not.toHaveBeenCalled()
      expect(service.append).not.toHaveBeenCalled()
    },
  )
  it.each([false, true])(
    'cria cabeçalhos canônicos somente em destino ausente ou vazio (%s)',
    async (exists) => {
      const service = new MemorySpreadsheets()

      if (exists) {
        service.tables.set('Painel', [])
      }

      const destination = new SheetsMigrationDestination(service, 'Painel')

      await destination.initialize()
      expect(service.ensureSheet).toHaveBeenCalledExactlyOnceWith(
        'Painel',
        APPLICATION_HEADERS,
      )
      expect(service.tables.get('Painel')).toEqual([[...APPLICATION_HEADERS]])
    },
  )
})
