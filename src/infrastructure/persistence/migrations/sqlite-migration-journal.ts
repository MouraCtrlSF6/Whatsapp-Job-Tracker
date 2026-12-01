import { DatabaseSync } from 'node:sqlite'
import type { MigrationJournal, MigrationPlan } from './migration-plan.js'
import { JobApplicationFactory } from '../../../domain/job-applications/factories/job-application-factory.js'
import { BusinessError } from '../../../domain/errors.js'
import { equivalentOpportunity } from '../../../domain/job-applications/opportunity-equivalence.js'

class SqliteMigrationJournal implements MigrationJournal {
  private readonly _database: DatabaseSync

  constructor(path: string) {
    this._database = new DatabaseSync(path)
    this._database.exec(
      'PRAGMA busy_timeout = 5000; CREATE TABLE IF NOT EXISTS aggregate_migrations(scope TEXT PRIMARY KEY, version INTEGER NOT NULL, payload TEXT NOT NULL, completed INTEGER NOT NULL DEFAULT 0);',
    )
  }

  ensureNoLegacy(spreadsheetId: string, origins: readonly string[]): void {
    const rows = this._database
      .prepare(
        'SELECT scope FROM aggregate_migrations WHERE version = 1 AND completed = 0',
      )
      .all()

    for (const row of rows) {
      if (this.relatedLegacy(
        String(row.scope),
        spreadsheetId,
        origins
      )) {
        throw new BusinessError(
          'Há uma migração versão 1 incompleta relacionada às origens. Conclua-a na versão anterior.',
        )
      }
    }
  }

  load(scope: string): MigrationPlan | undefined {
    const row = this._database
      .prepare(
        'SELECT version, payload FROM aggregate_migrations WHERE scope = ?',
      )
      .get(scope)

    if (!row) {
      return undefined
    }

    if (row.version !== 2) {
      throw new BusinessError('Versão de migração incompatível.')
    }

    const plan = JSON.parse(String(row.payload)) as MigrationPlan

    this.validate(plan, scope)

    return plan
  }

  save(plan: MigrationPlan): void {
    this.validate(plan, plan.scope)

    const previous = this.load(plan.scope)

    if (previous && JSON.stringify(previous) !== JSON.stringify(plan)) {
      throw new BusinessError(
        'O mapeamento persistido da migração não pode ser substituído.',
      )
    }

    this._database
      .prepare(
        'INSERT OR IGNORE INTO aggregate_migrations(scope, version, payload) VALUES (?, 2, ?)',
      )
      .run(plan.scope, JSON.stringify(plan))
  }

  complete(scope: string): void {
    this.load(scope)
    this._database
      .prepare(
        'UPDATE aggregate_migrations SET completed = 1 WHERE scope = ? AND version = 2',
      )
      .run(scope)
  }

  close(): void {
    this._database.close()
  }

  private relatedLegacy(
    scope: string,
    spreadsheetId: string,
    origins: readonly string[],
  ): boolean {
    if (!scope.startsWith(spreadsheetId + '/')) {
      return false
    }

    return origins.some(
      (origin) =>
        scope.endsWith('/' + origin) || scope.includes('/' + origin + '/'),
    )
  }

  private validate(plan: MigrationPlan, scope: string): void {
    if (
      plan.version !== 2 ||
      plan.scope !== scope ||
      !/^[a-f0-9]{64}$/.test(plan.fingerprint)
    ) {
      throw new BusinessError('Mapeamento de migração inválido.')
    }

    this.validateSource(plan)
    this.validateEntries(plan)
  }

  private validateSource(plan: MigrationPlan): void {
    if (
      !plan.source?.opportunities ||
      !plan.source.applications ||
      plan.source.opportunities === plan.source.applications
    ) {
      throw new BusinessError('Origens inválidas no mapeamento de migração.')
    }
  }

  private validateEntries(plan: MigrationPlan): void {
    const ids = new Set<string>()

    const references = new Set<string>()

    for (const [index, entry] of plan.entries.entries()) {
      JobApplicationFactory.rehydrate(entry.application)

      if (
        !entry.opportunityId ||
        ids.has(entry.application.id) ||
        references.has(entry.opportunityId)
      ) {
        throw new BusinessError(
          'Identidades inválidas no mapeamento de migração.',
        )
      }

      if (
        plan.entries
          .slice(0, index)
          .some((other) =>
            equivalentOpportunity(
              other.application.opportunity,
              entry.application.opportunity,
            ),
          )
      ) {
        throw new BusinessError(
          'Oportunidades duplicadas no mapeamento de migração.',
        )
      }

      ids.add(entry.application.id)
      references.add(entry.opportunityId)
    }
  }
}

export { SqliteMigrationJournal }
