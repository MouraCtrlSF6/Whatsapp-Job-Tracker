import type { TrackedJobDto } from '../dtos/tracked-job-dto.js'
import { JOB_FIELDS } from '../../shared-kernel/constants/job-constants.js'

function jobSignature(job: TrackedJobDto): string {
  return JSON.stringify(JOB_FIELDS.map((key) => job[key]))
}

export { jobSignature }
