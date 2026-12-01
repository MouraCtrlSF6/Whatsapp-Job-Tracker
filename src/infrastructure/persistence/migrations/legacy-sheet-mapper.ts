import { BusinessError } from '../../../domain/errors.js'
import {
  Opportunity,
  type OpportunitySnapshot,
} from '../../../domain/job-applications/value-objects/opportunity.js'
import {
  Consultancy,
  JobRegion,
} from '../../../domain/job-applications/opportunity-values.js'
import { ApplicationStatus } from '../../../domain/job-applications/application-status.js'
import { exactSnapshot } from '../../../domain/primitives/exact-snapshot.js'
import { enumField, textField } from '../../../domain/validation.js'

const OPPORTUNITY_HEADERS = [
  'OPPORTUNITY_ID',
  'EXTERNAL_ID',
  'TITLE',
  'REGION',
  'COMPANY',
  'CONSULTANCY',
  'LINK',
] as const

const LEGACY_APPLICATION_HEADERS = [
  'APPLICATION_ID',
  'OPPORTUNITY_ID',
  'STATUS',
] as const

interface LegacyOpportunity {
  readonly id: string
  readonly opportunity: OpportunitySnapshot
}

interface LegacyApplication {
  readonly id: string
  readonly opportunityId: string
  readonly status: ApplicationStatus
}

interface LegacyJobSnapshot {
  readonly opportunitiesTitle: string
  readonly applicationsTitle: string
  readonly opportunities: readonly LegacyOpportunity[]
  readonly applications: readonly LegacyApplication[]
}

interface LegacyJobReader {
  read(): Promise<LegacyJobSnapshot>
}

function quoteSheet(title: string): string {
  return "'" + title.replaceAll("'", "''") + "'"
}

function tableRows(rows: unknown[][], headers: readonly string[]): string[][] {
  if (JSON.stringify(rows[0]) !== JSON.stringify(headers)) {
    throw new BusinessError('Cabeçalhos de origem incompatíveis.')
  }

  return rows
    .slice(1)
    .filter((row) =>
      row.some((cell) => cell !== '' && cell !== null && cell !== undefined),
    )
    .map((row) => {
      if (row.length > headers.length) {
        throw new BusinessError('A origem contém colunas inesperadas.')
      }

      return headers.map((_, index) => {
        const cell = row[index] ?? ''

        if (typeof cell !== 'string') {
          throw new BusinessError('As células de origem devem ser texto.')
        }

        return cell
      })
    })
}

function legacyOpportunity(cells: readonly string[]): LegacyOpportunity {
  const input = {
    externalId: cells[1]!,
    title: cells[2]!,
    region: cells[3] as JobRegion,
    company: cells[4]!,
    consultancy: cells[5] as Consultancy,
    link: cells[6]!,
  }

  const opportunity = new Opportunity(input)

  exactSnapshot(input, opportunity.snapshot)

  return {
    id: persistedId(cells[0]!),
    opportunity: opportunity.snapshot,
  }
}

function persistedId(value: string): string {
  const id = textField(
    value,
    'id',
    200
  )

  if (id !== value) {
    throw new BusinessError('Identidade de origem inválida.')
  }

  return id
}

function legacyApplication(cells: readonly string[]): LegacyApplication {
  return {
    id: persistedId(cells[0]!),
    opportunityId: persistedId(cells[1]!),
    status: enumField(
      cells[2],
      'status',
      Object.values(ApplicationStatus)
    ),
  }
}

export {
  OPPORTUNITY_HEADERS,
  LEGACY_APPLICATION_HEADERS,
  quoteSheet,
  tableRows,
  legacyOpportunity,
  legacyApplication,
}

export type {
  LegacyOpportunity,
  LegacyApplication,
  LegacyJobSnapshot,
  LegacyJobReader,
}
