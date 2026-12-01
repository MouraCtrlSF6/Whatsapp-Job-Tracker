import { ApplicationStatus } from '../../../domain/job-applications/application-status.js'
import { JobRegion } from '../../../domain/job-applications/opportunity-values.js'
import { JobField } from '../../../shared-kernel/enums/job-field.js'

const REGION_PREFIXES: Record<JobRegion, string> = {
  [JobRegion.Brazil]: '⚽',
  [JobRegion.NorthAmerica]: '🍟',
  [JobRegion.Emea]: '🥖',
}

const STATUS_PREFIXES: Record<ApplicationStatus, string> = {
  [ApplicationStatus.Applied]: '✨',
  [ApplicationStatus.Pending]: '🚨',
  [ApplicationStatus.NotApplicable]: '🧐',
  [ApplicationStatus.Rejected]: '🤡',
  [ApplicationStatus.Offered]: '🎉',
}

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
