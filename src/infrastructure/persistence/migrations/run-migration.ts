import { LegacyJobSheet } from './legacy-job-sheet.js'
import { SpreadsheetsService } from '../../services/spreadsheets/spreadsheets-service.js'
import { SheetsJobApplicationRepository } from '../../repositories/sheets/sheets-job-application-repository.js'
import { SqliteChangeProposalRepository } from '../../repositories/sqlite/sqlite-change-proposal-repository.js'
import { SqliteMigrationJournal } from './sqlite-migration-journal.js'
import { SheetsMigrationDestination } from './sheets-migration-destination.js'
import { MigrateAggregates } from './migrate-aggregates.js'

interface MigrationConfiguration {
  readonly databasePath: string
  readonly spreadsheetId: string
  readonly applicationsSheetName: string
}

interface MigrationSources {
  readonly opportunities: string
  readonly applications: string
}
async function runAggregateMigration(
  config: MigrationConfiguration,
  sources: MigrationSources,
  executeMigration: boolean,
): Promise<number> {
  const proposals = new SqliteChangeProposalRepository(config.databasePath)

  try {
    return await runWithJournal(
      config,
      sources,
      proposals,
      executeMigration
    )
  } finally {
    proposals.close()
  }
}

async function runWithJournal(
  config: MigrationConfiguration,
  sources: MigrationSources,
  proposals: SqliteChangeProposalRepository,
  executeMigration: boolean,
): Promise<number> {
  const journal = new SqliteMigrationJournal(config.databasePath)

  try {
    const migration = composeMigration(
      config,
      sources,
      proposals,
      journal
    )

    const plan = executeMigration
      ? await migration.execute()
      : await migration.preview()

    return plan.entries.length
  } finally {
    journal.close()
  }
}

function composeMigration(
  config: MigrationConfiguration,
  sources: MigrationSources,
  proposals: SqliteChangeProposalRepository,
  journal: SqliteMigrationJournal,
): MigrateAggregates {
  const service = new SpreadsheetsService()

  const scope =
    'v2:' +
    JSON.stringify([
      config.spreadsheetId,
      sources.opportunities,
      sources.applications,
      config.applicationsSheetName,
    ])

  return new MigrateAggregates(
    new LegacyJobSheet(
      service,
      sources.opportunities,
      sources.applications
    ),
    new SheetsJobApplicationRepository(service, config.applicationsSheetName),
    proposals,
    journal,
    new SheetsMigrationDestination(service, config.applicationsSheetName),
    scope,
    config.applicationsSheetName,
    config.spreadsheetId,
  )
}

export { runAggregateMigration }

export type { MigrationSources }
