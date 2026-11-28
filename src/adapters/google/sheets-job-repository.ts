import { BusinessError } from '../../domain/errors.js'

import { JOB_FIELDS, type Job } from '../../domain/job.js'

import type { JobRecord, JobSnapshot } from '../../application/models.js'

import type { JobRepository } from '../../application/ports.js'

import { hasTemplateHeaders, parseSheet, quoteSheet } from './sheet-mapper.js'

import {
  cellFormat,
  sheetValue,
  type CellFormat,
  type ColumnFormat,
} from './sheet-presentation.js'

interface CellUpdate {
  range: string
  values: string[][]
  format?: CellFormat
}

interface SheetsApi {
  titles(): Promise<string[]>
  values(range: string): Promise<unknown[][]>
  append(
    range: string,
    values: string[][],
    formats?: ColumnFormat[],
  ): Promise<void>
  update(data: CellUpdate[]): Promise<void>
}

class SheetsJobRepository implements JobRepository {
  constructor(
    private api: SheetsApi,
    private configuredName?: string,
  ) {}

  async read(): Promise<JobSnapshot> {
    const location = await this.selectSheet()

    return parseSheet(
      location,
      await this.api.values(`${quoteSheet(location)}!A:G`),
    )
  }

  async append(location: string, job: Job): Promise<void> {
    const formats = JOB_FIELDS.flatMap((field, column) => {
      const format = cellFormat(field, job[field])

      return format
        ? [
          {
            column,
            format,
          },
        ]
        : []
    })

    await this.api.append(
      `${quoteSheet(location)}!A:G`,
      [JOB_FIELDS.map((field) => sheetValue(field, job[field]))],
      formats,
    )
  }

  async update(location: string, before: JobRecord, next: Job): Promise<void> {
    const changes = JOB_FIELDS.flatMap((field, column) => {
      if (before.job[field] === next[field]) {
        return []
      }

      return [
        {
          range: `${quoteSheet(location)}!${String.fromCharCode(65 + column)}${before.row}`,
          values: [[sheetValue(field, next[field])]],
          format: cellFormat(field, next[field]),
        },
      ]
    })

    if (changes.length) {
      await this.api.update(changes)
    }
  }

  private async selectSheet(): Promise<string> {
    const titles = await this.api.titles()

    if (this.configuredName) {
      if (!titles.includes(this.configuredName)) {
        throw new BusinessError('A aba configurada não foi encontrada.')
      }

      return this.configuredName
    }

    const compatible: string[] = []

    for (const title of titles) {
      const rows = await this.api.values(`${quoteSheet(title)}!A1:G1`)

      if (hasTemplateHeaders(rows[0])) {
        compatible.push(title)
      }
    }

    if (compatible.length !== 1) {
      throw new BusinessError(
        'Defina GOOGLE_SHEET_NAME para identificar uma única aba compatível.',
      )
    }

    return compatible[0]!
  }
}

export { SheetsJobRepository }

export type { CellUpdate, SheetsApi }
