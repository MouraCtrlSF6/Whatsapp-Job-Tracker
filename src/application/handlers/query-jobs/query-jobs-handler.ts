import { ApplicationStatus } from '../../../domain/job-applications/application-status.js'
import { OpportunityLink } from '../../../domain/job-applications/value-objects/opportunity-link.js'
import {
  enumField,
  httpLink,
  objectInput,
  textField,
} from '../../../domain/validation.js'
import {
  Consultancy,
  JobRegion,
} from '../../../domain/job-applications/opportunity-values.js'
import { JOB_FIELDS } from '../../../shared-kernel/constants/job-constants.js'
import { JobField } from '../../../shared-kernel/enums/job-field.js'

import type { TrackedJobDto } from '../../dtos/tracked-job-dto.js'
import { JobQueryResultDto } from '../../dtos/job-query-result-dto.js'
import { IQueryJobsHandler } from './iquery-jobs-handler.js'
import type { IReadJobsHandler } from '../read-jobs/iread-jobs-handler.js'

type JobFilters = Partial<TrackedJobDto>

class QueryJobsHandler extends IQueryJobsHandler {
  constructor(private readonly _readJobsHandler: IReadJobsHandler) {
    super()
  }

  async handle(input: unknown): Promise<JobQueryResultDto> {
    const filters = this.parseFilters(input)

    const records = (await this._readJobsHandler.handle()).records.filter(
      (record) => this.matchesFilters(record.job, filters),
    )

    return new JobQueryResultDto(
      records.length,
      records.slice(0, 40),
      records.length > 40,
    )
  }

  private parseFilters(input: unknown): JobFilters {
    const inputFilters = objectInput(input, JOB_FIELDS)

    const filters: Record<string, string> = {}

    for (const [field, value] of Object.entries(inputFilters)) {
      this.addFilter(
        filters,
        field,
        value
      )
    }

    this.validateChoices(filters)

    if (filters.link) {
      httpLink(filters.link)
    }

    return filters as JobFilters
  }

  private addFilter(
    filters: Record<string, string>,
    field: string,
    value: unknown,
  ): void {
    if (value === undefined || value === null) {
      return
    }

    filters[field] = textField(
      value,
      field,
      field === JobField.Link ? 2048 : 500,
    )
  }

  private validateChoices(filters: Record<string, string>): void {
    if (filters.region) {
      enumField(
        filters.region,
        'region',
        Object.values(JobRegion)
      )
    }

    if (filters.status) {
      enumField(
        filters.status,
        'status',
        Object.values(ApplicationStatus)
      )
    }

    if (filters.consultancy) {
      enumField(
        filters.consultancy,
        'consultancy',
        Object.values(Consultancy)
      )
    }
  }

  private matchesFilters(job: TrackedJobDto, filters: JobFilters): boolean {
    return Object.entries(filters).every(([field, value]) =>
      this.matchesField(
        job,
        field as JobField,
        value
      ),
    )
  }

  private matchesField(
    job: TrackedJobDto,
    field: JobField,
    value: string,
  ): boolean {
    if (field === JobField.Link) {
      return (
        new OpportunityLink(job.link).canonical ===
        new OpportunityLink(value).canonical
      )
    }

    if (field === JobField.Company || field === JobField.Title) {
      return this.searchText(job[field]).includes(this.searchText(value))
    }

    return this.searchText(job[field]) === this.searchText(value)
  }

  private searchText(value: string): string {
    return value
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      .trim()
  }
}

export { QueryJobsHandler }
