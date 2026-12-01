import type { JobApplication } from '../job-application.js'
import type { OpportunitySnapshot } from '../value-objects/opportunity.js'

interface IJobApplicationRepository {
  findById(id: string): Promise<JobApplication | undefined>
  findMatching(opportunity: OpportunitySnapshot): Promise<JobApplication[]>
  list(): Promise<JobApplication[]>
  save(application: JobApplication): Promise<void>
}

export type { IJobApplicationRepository }
