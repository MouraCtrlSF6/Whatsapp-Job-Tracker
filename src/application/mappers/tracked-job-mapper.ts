import type { ApplicationSnapshot } from '../../domain/job-applications/job-application.js'
import { TrackedJobDto } from '../dtos/tracked-job-dto.js'

function toTrackedJobDto(application: ApplicationSnapshot): TrackedJobDto {
  const opportunity = application.opportunity

  return new TrackedJobDto(
    opportunity.externalId,
    opportunity.title,
    opportunity.region,
    opportunity.company,
    opportunity.consultancy,
    opportunity.link,
    application.status,
  )
}

export { toTrackedJobDto }
