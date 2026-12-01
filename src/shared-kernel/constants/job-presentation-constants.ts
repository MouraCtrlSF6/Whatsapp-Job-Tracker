import { ApplicationStatus } from '../../domain/job-applications/application-status.js'
import { JobRegion } from '../../domain/job-applications/opportunity-values.js'

const REGION_PREFIXES: Readonly<Record<JobRegion, string>> = Object.freeze({
  [JobRegion.Brazil]: '⚽',
  [JobRegion.NorthAmerica]: '🍟',
  [JobRegion.Emea]: '🥖',
})

const STATUS_PREFIXES: Readonly<Record<ApplicationStatus, string>> =
  Object.freeze({
    [ApplicationStatus.Applied]: '✨',
    [ApplicationStatus.Pending]: '🚨',
    [ApplicationStatus.NotApplicable]: '🧐',
    [ApplicationStatus.Rejected]: '🤡',
    [ApplicationStatus.Offered]: '🎉',
  })

export { REGION_PREFIXES, STATUS_PREFIXES }
