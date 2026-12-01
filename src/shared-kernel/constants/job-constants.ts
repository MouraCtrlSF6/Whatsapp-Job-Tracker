import { ApplicationStatus } from '../../domain/job-applications/application-status.js'
import {
  JobRegion,
  Consultancy,
} from '../../domain/job-applications/opportunity-values.js'
import { JobField } from '../enums/job-field.js'

const REGIONS = Object.values(JobRegion)

const STATUSES = Object.values(ApplicationStatus)

const CONSULTANCY = Object.values(Consultancy)

const JOB_FIELDS = Object.values(JobField)

export { REGIONS, STATUSES, CONSULTANCY, JOB_FIELDS }
