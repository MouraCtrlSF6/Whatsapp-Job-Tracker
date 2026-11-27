import { matchesField, parseFilters, type JobField } from '../domain/job.js'

import type { JobRepository } from './ports.js'

import type { QueryResult } from './models.js'

class QueryJobs {
  constructor(private jobs: JobRepository) {}

  async execute(input: unknown): Promise<QueryResult> {
    const filters = parseFilters(input)

    const snapshot = await this.jobs.read()

    const records = snapshot.records.filter(({ job }) =>
      Object.entries(filters).every(([field, value]) =>
        matchesField(
          job,
          field as JobField,
          value,
        )))

    return {
      total: records.length,
      records: records.slice(0, 40),
      limited: records.length > 40,
    }
  }
}

export { QueryJobs }
