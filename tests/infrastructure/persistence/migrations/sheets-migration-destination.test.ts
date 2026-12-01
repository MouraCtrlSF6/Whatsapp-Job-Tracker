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
    await expect(destination.validate(plan)).rejects.toThrow('cabeçalhos')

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
