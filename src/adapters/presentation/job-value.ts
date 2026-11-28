import { ApplicationStatus, JobField, JobRegion } from '../../domain/job.js'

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

function displayJobValue(field: JobField, value: string): string {
  if (field === JobField.Region) {
    return `${REGION_PREFIXES[value as JobRegion]} ${value}`
  }

  if (field === JobField.Status) {
    return `${STATUS_PREFIXES[value as ApplicationStatus]} ${value.toLocaleUpperCase('pt-BR')}`
  }

  if (field === JobField.Consultancy) {
    return value.toLocaleUpperCase('pt-BR')
  }

  return value
}

export { displayJobValue }
