import type { ApplicationStatus } from '../../domain/job-applications/application-status.js'
import type {
  Consultancy,
  JobRegion,
} from '../../domain/job-applications/opportunity-values.js'

class TrackedJobDto {
  constructor(
    public readonly id: string,
    public readonly title: string,
    public readonly region: JobRegion,
    public readonly company: string,
    public readonly consultancy: Consultancy,
    public readonly link: string,
    public readonly status: ApplicationStatus,
  ) {}
}

export { TrackedJobDto }
