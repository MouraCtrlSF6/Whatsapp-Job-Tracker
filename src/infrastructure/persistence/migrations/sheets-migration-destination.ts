import { BusinessError } from '../../../domain/errors.js'
import type { MigrationDestination } from './migrate-aggregates.js'
import type { MigrationPlan } from './migration-plan.js'
import type { ISpreadsheetsService } from '../../services/spreadsheets/ispreadsheets-service.js'
import {
  APPLICATION_HEADERS,
  applicationToRow,
} from '../../repositories/sheets/adapters/application-row.js'
import { JobApplicationFactory } from '../../../domain/job-applications/factories/job-application-factory.js'

class SheetsMigrationDestination implements MigrationDestination {
  constructor(
    private readonly _service: ISpreadsheetsService,
    private readonly _applicationsTitle: string,
  ) {}

  async validate(plan: MigrationPlan): Promise<void> {
    const titles = await this._service.titles()

    await this.validateTable(
      this._applicationsTitle,
      APPLICATION_HEADERS,
      plan.entries.map((entry) =>
        applicationToRow(JobApplicationFactory.rehydrate(entry.application)),
      ),
      titles,
    )
  }

  async initialize(): Promise<void> {
    await this._service.ensureSheet(
      this._applicationsTitle,
      APPLICATION_HEADERS,
    )
  }

  private async validateTable(
    title: string,
    headers: readonly string[],
    expected: readonly string[][],
    titles: readonly string[],
  ): Promise<void> {
    if (!titles.includes(title)) {
      return
    }

    const rows = await this._service.values(`'${title.replace(/'/g, "''")}'`)

    if (rows.length === 0) {
      return
    }

    if (JSON.stringify(rows[0]) !== JSON.stringify(headers)) {
      throw new BusinessError(
        'A aba de destino possui cabeçalhos incompatíveis.',
      )
    }

    this.validateRows(rows.slice(1), expected)
  }

  private validateRows(rows: unknown[][], expected: readonly string[][]): void {
    const remaining = new Map(expected.map((row) => [row[0], row]))

    for (const row of rows) {
      this.validateRow(row, remaining)
    }
  }

  private validateRow(
    row: unknown[],
    remaining: Map<string | undefined, string[]>,
  ): void {
    if (row.every((cell) => cell === '')) {
      return
    }

    const expected = remaining.get(String(row[0]))

    if (!expected || JSON.stringify(row) !== JSON.stringify(expected)) {
      throw new BusinessError(
        'O destino contém registros incompatíveis com o mapeamento da migração.',
      )
    }

    remaining.delete(expected[0])
  }
}

export { SheetsMigrationDestination }
