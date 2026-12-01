import { BusinessError } from '../../../../domain/errors.js'
import { ApplicationStatus } from '../../../../domain/job-applications/application-status.js'
import {
  Consultancy,
  JobRegion,
} from '../../../../domain/job-applications/opportunity-values.js'
import {
  REGION_PREFIXES,
  STATUS_PREFIXES,
} from '../../../../shared-kernel/constants/job-presentation-constants.js'

function comparableValue(value: string): string {
  return value.normalize('NFC').trim().toLocaleUpperCase('pt-BR')
}

function canonicalValue<T extends string>(
  value: string,
  values: readonly T[],
  prefixes: Readonly<Partial<Record<T, string>>>,
  field: string,
): T {
  const normalized = comparableValue(value)

  const matched = values.find((candidate) => {
    if (normalized === comparableValue(candidate)) {
      return true
    }

    const prefix = prefixes[candidate]

    return (
      prefix !== undefined &&
      normalized === comparableValue(`${prefix} ${candidate}`)
    )
  })

  if (matched === undefined) {
    throw new BusinessError(`Campo inválido na planilha: ${field}.`)
  }

  return matched
}

function normalizeApplicationCells(cells: readonly unknown[]): string[] {
  if (cells.length !== 8) {
    throw new BusinessError('A candidatura deve conter oito células.')
  }

  const normalized = cells.map((cell) => {
    if (typeof cell !== 'string') {
      throw new BusinessError('As células da candidatura devem ser texto.')
    }

    return cell
  })

  normalized[3] = canonicalValue(
    normalized[3]!,
    Object.values(JobRegion),
    REGION_PREFIXES,
    'region',
  )
  normalized[5] = canonicalValue(
    normalized[5]!,
    Object.values(Consultancy),
    {},
    'consultancy',
  )
  normalized[6] = canonicalValue(
    normalized[6]!,
    Object.values(ApplicationStatus),
    STATUS_PREFIXES,
    'status',
  )

  return normalized
}

function regionCell(value: JobRegion): string {
  return `${REGION_PREFIXES[value]} ${value}`
}

function statusCell(value: ApplicationStatus): string {
  return `${STATUS_PREFIXES[value]} ${value.toLocaleUpperCase('pt-BR')}`
}

export { normalizeApplicationCells, regionCell, statusCell }
