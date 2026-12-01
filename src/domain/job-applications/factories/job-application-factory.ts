import { exactSnapshot } from '../../primitives/exact-snapshot.js'
import { ApplicationStatus } from '../application-status.js'
import { JobApplication, type ApplicationSnapshot } from '../job-application.js'
import type { OpportunitySnapshot } from '../value-objects/opportunity.js'

class JobApplicationFactory {
  static create(id: string, opportunity: OpportunitySnapshot): JobApplication {
    return new JobApplication({
      id,
      opportunity,
      status: ApplicationStatus.Pending,
    })
  }

  static rehydrate(input: ApplicationSnapshot): JobApplication {
    const application = new JobApplication(input)

    exactSnapshot(
      {
        id: input.id,
        status: input.status,
      },
      {
        id: application.id,
        status: application.snapshot.status,
      },
    )
    exactSnapshot(input.opportunity, application.snapshot.opportunity)

    return application
  }
}

export { JobApplicationFactory }
