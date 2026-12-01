import { BusinessError } from '../../../domain/errors.js'
import type { IJobApplicationRepository } from '../../../domain/job-applications/repositories/ijob-application-repository.js'
import type { JobApplication } from '../../../domain/job-applications/job-application.js'
import type { OpportunitySnapshot } from '../../../domain/job-applications/value-objects/opportunity.js'
import { equivalentOpportunity } from '../../../domain/job-applications/opportunity-equivalence.js'
import type { ISpreadsheetsService } from '../../services/spreadsheets/ispreadsheets-service.js'
import {
  APPLICATION_HEADERS,
  applicationFromRow,
  applicationToRow,
} from './adapters/application-row.js'
import { SheetTable } from './sheet-table.js'

class SheetsJobApplicationRepository implements IJobApplicationRepository {
  private readonly _table: SheetTable

  constructor(service: ISpreadsheetsService, title = 'CandidaturasV2') {
    this._table = new SheetTable(
      service,
      title,
      APPLICATION_HEADERS
    )
  }

  async findById(id: string): Promise<JobApplication | undefined> {
    return (await this.list()).find((application) => application.id === id)
  }

  async findMatching(
    opportunity: OpportunitySnapshot,
  ): Promise<JobApplication[]> {
    return (await this.list()).filter((application) =>
      equivalentOpportunity(application.snapshot.opportunity, opportunity),
    )
  }

  async list(): Promise<JobApplication[]> {
    const applications = (await this._table.read()).map((record) =>
      applicationFromRow(record.cells),
    )

    this.validateUnique(applications)

    return applications
  }

  async save(application: JobApplication): Promise<void> {
    const others = (await this.list()).filter(
      (other) => other.id !== application.id,
    )

    this.validateUnique([...others, application])
    await this._table.save(application.id, applicationToRow(application))
  }

  private validateUnique(applications: readonly JobApplication[]): void {
    for (const [index, application] of applications.entries()) {
      if (
        applications
          .slice(0, index)
          .some((other) =>
            equivalentOpportunity(
              other.snapshot.opportunity,
              application.snapshot.opportunity,
            ),
          )
      ) {
        throw new BusinessError(
          'Já existe uma candidatura para essa oportunidade.',
        )
      }
    }
  }
}
export { SheetsJobApplicationRepository }
