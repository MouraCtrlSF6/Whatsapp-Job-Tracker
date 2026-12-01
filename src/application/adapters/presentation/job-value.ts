import type { ApplicationStatus } from '../../../domain/job-applications/application-status.js'
import type { JobRegion } from '../../../domain/job-applications/opportunity-values.js'
import {
  REGION_PREFIXES,
  STATUS_PREFIXES,
} from '../../../shared-kernel/constants/job-presentation-constants.js'
import { JobField } from '../../../shared-kernel/enums/job-field.js'

const VALUE_FORMATTERS: Partial<Record<JobField, (value: string) => string>> = {
  [JobField.Region]: (value) =>
    `${REGION_PREFIXES[value as JobRegion]} ${value}`,
  [JobField.Status]: (value) =>
    `${STATUS_PREFIXES[value as ApplicationStatus]} ${value.toLocaleUpperCase('pt-BR')}`,
  [JobField.Consultancy]: (value) => value.toLocaleUpperCase('pt-BR'),
}

function displayJobValue(field: JobField, value: string): string {
  const formatter = Object.hasOwn(VALUE_FORMATTERS, field)
    ? VALUE_FORMATTERS[field]
    : undefined

  return formatter ? formatter(value) : value
}

export { displayJobValue }
