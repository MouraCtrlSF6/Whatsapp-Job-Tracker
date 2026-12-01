import { createHash } from 'node:crypto'
import { JobApplicationFactory } from '../../../domain/job-applications/factories/job-application-factory.js'
import { BusinessError } from '../../../domain/errors.js'
import { equivalentOpportunity } from '../../../domain/job-applications/opportunity-equivalence.js'
import type { ApplicationSnapshot } from '../../../domain/job-applications/job-application.js'
import type { LegacyJobSnapshot } from './legacy-sheet-mapper.js'

interface MigrationEntry {
  readonly opportunityId: string
  readonly application: ApplicationSnapshot
}

interface MigrationPlan {
  readonly version: 2
  readonly scope: string
  readonly source: {
    readonly opportunities: string
    readonly applications: string
  }
  readonly fingerprint: string
  readonly entries: readonly MigrationEntry[]
}

interface MigrationJournal {
  load(scope: string): MigrationPlan | undefined
  save(plan: MigrationPlan): void
  complete(scope: string): void
  ensureNoLegacy(spreadsheetId: string, origins: readonly string[]): void
}

function compareIds(first: string, second: string): number {
  if (first === second) {
    return 0
  }

  return first < second ? -1 : 1
}

function migrationFingerprint(source: LegacyJobSnapshot): string {
  const stable = {
    opportunitiesTitle: source.opportunitiesTitle,
    applicationsTitle: source.applicationsTitle,
    opportunities: [...source.opportunities].sort((a, b) =>
      compareIds(a.id, b.id),
    ),
    applications: [...source.applications].sort((a, b) =>
      compareIds(a.id, b.id),
    ),
  }

  return createHash('sha256').update(JSON.stringify(stable)).digest('hex')
}

function buildMigration(
  source: LegacyJobSnapshot,
  scope: string,
): MigrationPlan {
  validateSource(source)

  const opportunities = new Map(
    source.opportunities.map((value) => [value.id, value.opportunity]),
  )

  const entries = source.applications
    .map((value) => ({
      opportunityId: value.opportunityId,
      application: JobApplicationFactory.rehydrate({
        id: value.id,
        status: value.status,
        opportunity: opportunities.get(value.opportunityId)!,
      }).snapshot,
    }))
    .sort((a, b) => compareIds(a.application.id, b.application.id))

  return {
    version: 2,
    scope,
    source: {
      opportunities: source.opportunitiesTitle,
      applications: source.applicationsTitle,
    },
    fingerprint: migrationFingerprint(source),
    entries,
  }
}

function validateSource(source: LegacyJobSnapshot): void {
  const ids = new Set(source.opportunities.map((value) => value.id))

  const applications = new Set(source.applications.map((value) => value.id))

  const references = new Set(
    source.applications.map((value) => value.opportunityId),
  )

  if (
    ids.size !== source.opportunities.length ||
    applications.size !== source.applications.length ||
    references.size !== source.applications.length
  ) {
    throw new BusinessError('IDs ou referências duplicados nas origens.')
  }

  if (
    ids.size !== references.size ||
    [...references].some((id) => !ids.has(id))
  ) {
    throw new BusinessError(
      'As origens contêm registros órfãos ou incompatíveis.',
    )
  }

  validateDuplicates(source)
}

function validateDuplicates(source: LegacyJobSnapshot): void {
  for (const [index, entry] of source.opportunities.entries()) {
    if (
      source.opportunities
        .slice(0, index)
        .some((other) =>
          equivalentOpportunity(other.opportunity, entry.opportunity),
        )
    ) {
      throw new BusinessError('A origem contém oportunidades duplicadas.')
    }
  }
}

export { buildMigration, migrationFingerprint }

export type { MigrationEntry, MigrationPlan, MigrationJournal }
