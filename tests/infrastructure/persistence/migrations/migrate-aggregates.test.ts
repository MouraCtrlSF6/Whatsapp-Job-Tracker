import { LegacyJobSheet } from '../../../../src/infrastructure/persistence/migrations/legacy-job-sheet.js'
import {
  OPPORTUNITY_HEADERS,
  LEGACY_APPLICATION_HEADERS,
} from '../../../../src/infrastructure/persistence/migrations/legacy-sheet-mapper.js'
import { SheetsMigrationDestination } from '../../../../src/infrastructure/persistence/migrations/sheets-migration-destination.js'
import { SheetsJobApplicationRepository } from '../../../../src/infrastructure/repositories/sheets/sheets-job-application-repository.js'
import { SqliteMigrationJournal } from '../../../../src/infrastructure/persistence/migrations/sqlite-migration-journal.js'
import { MemorySpreadsheets } from '../../../support/memory-spreadsheets.js'
import { describe, expect, it, vi } from 'vitest'
import { MigrateAggregates } from '../../../../src/infrastructure/persistence/migrations/migrate-aggregates.js'
import {
  buildMigration,
  migrationFingerprint,
  type MigrationPlan,
} from '../../../../src/infrastructure/persistence/migrations/migration-plan.js'
import {
  createProposalHandlers,
  FakeTime,
  job,
  MemoryJobs,
  MemoryState,
  migrationSource,
  WriteFailure,
} from '../../../support/fakes.js'
import { parseMigrationArguments } from '../../../../src/shared-kernel/migrate-aggregates.js'
function setup(destinationTitle = 'CandidaturasV2') {
  const jobs = new MemoryJobs()

  const state = new MemoryState()

  const time = new FakeTime()

  const source = { read: vi.fn(async () => migrationSource()) }

  let saved: MigrationPlan | undefined

  const journal = {
    load: vi.fn(() => saved),
    save: vi.fn((plan: MigrationPlan) => {
      saved = structuredClone(plan)
    }),
    complete: vi.fn(),
    ensureNoLegacy: vi.fn(),
  }

  const destination = {
    validate: vi.fn(async () => {}),
    initialize: vi.fn(async () => {}),
  }

  const repository = jobs.applicationRepository

  const save = vi.spyOn(repository, 'save')

  const migration = new MigrateAggregates(
    source,
    repository,
    state,
    journal,
    destination,
    'v2:test',
    destinationTitle,
    'sheet',
  )

  return {
    migration,
    jobs,
    state,
    time,
    source,
    journal,
    destination,
    save,
  }
}

describe('MigrateAggregates versão 2', () => {
  it('simula sem gravar e persiste o manifesto antes da criação da aba', async () => {
    const { migration, jobs, journal, destination } = setup()

    const preview = await migration.preview()

    expect(preview.version).toBe(2)
    expect(preview.entries[0]).toMatchObject({
      opportunityId: 'op',
      application: {
        id: 'app',
        opportunity: { externalId: '00042' },
      },
    })
    expect(jobs.writes).toBe(0)
    expect(journal.save).not.toHaveBeenCalled()
    expect(destination.initialize).not.toHaveBeenCalled()
    await migration.execute()
    expect(journal.save.mock.invocationCallOrder[0]).toBeLessThan(
      destination.initialize.mock.invocationCallOrder[0]!,
    )
    expect(jobs.writes).toBe(1)
    expect(journal.complete).toHaveBeenCalledWith('v2:test')
  })
  it('retoma timeout após escrita com o mesmo ID sem repetir a escrita já verificada', async () => {
    const { migration, jobs, journal, save } = setup()

    jobs.failure = WriteFailure.After
    await expect(migration.execute()).rejects.toThrow('Timeout after write')

    const manifest = journal.save.mock.calls[0]![0]

    expect(journal.complete).not.toHaveBeenCalled()
    expect(await migration.execute()).toEqual(manifest)
    expect(jobs.snapshot.records[0]?.applicationId).toBe('app')
    expect(save).toHaveBeenCalledTimes(1)
  })
  it('preserva o manifesto diante de falha antes da escrita e retoma explicitamente', async () => {
    const { migration, journal, save } = setup()

    save.mockRejectedValueOnce(new Error('indisponível'))
    await expect(migration.execute()).rejects.toThrow('indisponível')
    expect(journal.complete).not.toHaveBeenCalled()

    const manifest = journal.save.mock.calls[0]![0]

    expect(await migration.execute()).toEqual(manifest)
    expect(save).toHaveBeenCalledTimes(2)
  })
  it('bloqueia origem modificada, destino igual à origem e migração v1 incompleta', async () => {
    const { migration, source, journal, destination } = setup()

    journal.save(await migration.preview())

    const changed = migrationSource()

    changed.opportunities[0]!.opportunity = {
      ...changed.opportunities[0]!.opportunity,
      title: 'Mudou',
    }
    source.read.mockResolvedValue(changed)
    await expect(migration.execute()).rejects.toThrow('origem mudou')
    expect(destination.initialize).not.toHaveBeenCalled()
    await expect(setup('Oportunidades').migration.preview()).rejects.toThrow(
      'diferente',
    )

    const legacy = setup()

    legacy.journal.ensureNoLegacy.mockImplementation(() => {
      throw new Error('v1 incompleta')
    })
    await expect(legacy.migration.execute()).rejects.toThrow('v1 incompleta')
    expect(legacy.destination.initialize).not.toHaveBeenCalled()
  })
  it('bloqueia proposta pendente antes de ler as origens', async () => {
    const { migration, jobs, state, time, source } = setup()

    await createProposalHandlers(
      jobs,
      state,
      time
    ).prepareCreate.handle(job)
    await expect(migration.preview()).rejects.toThrow('proposta pendente')
    expect(source.read).not.toHaveBeenCalled()
  })
  it('identifica origem por IDs, referências e conteúdo independentemente da ordem das linhas', () => {
    const first = migrationSource()

    first.opportunities.push({
      id: 'op2',
      opportunity: {
        ...first.opportunities[0]!.opportunity,
        externalId: '2',
        link: 'https://example.org/jobs/2',
      },
    })
    first.applications.push({
      id: 'app2',
      opportunityId: 'op2',
      status: job.status,
    })

    const reordered = structuredClone(first)

    reordered.opportunities.reverse()
    reordered.applications.reverse()
    expect(migrationFingerprint(first)).toBe(migrationFingerprint(reordered))
    expect(buildMigration(first, 'scope')).toEqual(
      buildMigration(reordered, 'scope'),
    )
    reordered.applications[0]!.id = 'changed'
    expect(migrationFingerprint(first)).not.toBe(
      migrationFingerprint(reordered),
    )
  })
  it('recusa órfãos, IDs duplicados, referências repetidas e oportunidades equivalentes', () => {
    const orphan = migrationSource()

    orphan.applications = []
    expect(() => buildMigration(orphan, 'scope')).toThrow('órfãos')

    const missing = migrationSource()

    missing.applications[0]!.opportunityId = 'missing'
    expect(() => buildMigration(missing, 'scope')).toThrow('órfãos')

    const duplicate = migrationSource()

    duplicate.applications.push({ ...duplicate.applications[0]! })
    expect(() => buildMigration(duplicate, 'scope')).toThrow('duplicados')

    const duplicateOpportunity = migrationSource()

    duplicateOpportunity.opportunities.push({
      ...duplicateOpportunity.opportunities[0]!,
    })
    expect(() => buildMigration(duplicateOpportunity, 'scope')).toThrow(
      'duplicados',
    )

    const repeatedReference = migrationSource()

    repeatedReference.applications.push({
      ...repeatedReference.applications[0]!,
      id: 'app2',
    })
    expect(() => buildMigration(repeatedReference, 'scope')).toThrow(
      'duplicados',
    )

    const equivalent = migrationSource()

    equivalent.opportunities.push({
      ...equivalent.opportunities[0]!,
      id: 'op2',
    })
    equivalent.applications.push({
      id: 'app2',
      opportunityId: 'op2',
      status: job.status,
    })
    expect(() => buildMigration(equivalent, 'scope')).toThrow('duplicadas')
  })
  it('exige duas origens explícitas e backup confirmado para execução', () => {
    const args = [
      '--source-opportunities',
      'Oportunidades',
      '--source-applications',
      'Candidaturas',
    ]

    expect(parseMigrationArguments(args)).toEqual({
      sources: {
        opportunities: 'Oportunidades',
        applications: 'Candidaturas',
      },
      execute: false,
    })
    expect(() => parseMigrationArguments([])).toThrow('explicitamente')
    expect(() => parseMigrationArguments([...args, '--execute'])).toThrow(
      'backup',
    )
    expect(
      parseMigrationArguments([...args, '--execute', '--backup-confirmed'])
        .execute,
    ).toBe(true)
    expect(() => parseMigrationArguments([...args, '--unknown'])).toThrow(
      'desconhecida',
    )
    expect(() =>
      parseMigrationArguments([...args, '--source-applications', 'other']),
    ).toThrow('única')
  })
})

describe('conversão integrada com Sheets simulado e diário SQLite', () => {
  it('simula, retoma escrita incerta e verifica o destino completo sem tocar as origens', async () => {
    const service = new MemorySpreadsheets()

    service.tables.set('Oportunidades', [
      [...OPPORTUNITY_HEADERS],
      [
        'op',
        job.id,
        job.title,
        job.region,
        job.company,
        job.consultancy,
        job.link,
      ],
    ])
    service.tables.set('Candidaturas', [
      [...LEGACY_APPLICATION_HEADERS],
      ['app', 'op', job.status],
    ])

    const original = structuredClone(service.tables)

    const journal = new SqliteMigrationJournal(':memory:')

    const migration = new MigrateAggregates(
      new LegacyJobSheet(
        service,
        'Oportunidades',
        'Candidaturas'
      ),
      new SheetsJobApplicationRepository(service),
      new MemoryState(),
      journal,
      new SheetsMigrationDestination(service, 'CandidaturasV2'),
      'v2:integrated',
      'CandidaturasV2',
      'sheet',
    )

    try {
      const preview = await migration.preview()

      expect(service.tables).toEqual(original)
      expect(journal.load('v2:integrated')).toBeUndefined()

      const append = service.append.getMockImplementation()!

      service.append.mockImplementationOnce(async (range, rows) => {
        await append(range, rows)

        throw new Error('resposta perdida')
      })
      await expect(migration.execute()).rejects.toThrow('resposta perdida')
      expect(journal.load('v2:integrated')).toEqual(preview)
      expect(await migration.execute()).toEqual(preview)
      expect(service.append).toHaveBeenCalledTimes(1)
      expect(service.tables.get('CandidaturasV2')?.[1]).toEqual([
        'app',
        job.id,
        job.title,
        job.region,
        job.company,
        job.consultancy,
        job.status,
        job.link,
      ])
      expect(service.tables.get('Oportunidades')).toEqual(
        original.get('Oportunidades'),
      )
      expect(service.tables.get('Candidaturas')).toEqual(
        original.get('Candidaturas'),
      )
    } finally {
      journal.close()
    }
  })
})
