import { BusinessError } from '../../../domain/errors.js'
import type { MigrationDestination } from './migrate-aggregates.js'
import type { MigrationPlan } from './migration-plan.js'
import type { ISpreadsheetsService } from '../../services/spreadsheets/ispreadsheets-service.js'
import {
  APPLICATION_HEADERS,
  applicationToRow,
} from '../../repositories/sheets/adapters/application-row.js'
import { JobApplicationFactory } from '../../../domain/job-applications/factories/job-application-factory.js'
import { normalizeApplicationHeaders } from '../../repositories/sheets/adapters/application-headers.js'
import { normalizeApplicationCells } from '../../repositories/sheets/adapters/application-cell.js'

class SheetsMigrationDestination implements MigrationDestination {
  constructor(
    private readonly _service: ISpreadsheetsService,
    private readonly _applicationsTitle: string,
  ) {}

  async validate(plan: MigrationPlan): Promise<void> {
    const titles = await this._service.titles()

    await this.validateTable(
      plan.entries.map((entry) =>
        applicationToRow(JobApplicationFactory.rehydrate(entry.application)),
      ),
      titles,
    )
  }

  async initialize(): Promise<void> {
    const titles = await this._service.titles()

    if (titles.includes(this._applicationsTitle)) {
      const rows = await this._service.values(this.range)

      if (rows.length > 0) {
        normalizeApplicationHeaders(rows[0]!)

        return
      }
    }

    await this._service.ensureSheet(
      this._applicationsTitle,
      APPLICATION_HEADERS,
    )
  }

  private get range(): string {
    return `'${this._applicationsTitle.replace(/'/g, "''")}'`
  }

  private async validateTable(
    expected: readonly string[][],
    titles: readonly string[],
  ): Promise<void> {
    if (!titles.includes(this._applicationsTitle)) {
      return
    }

    const rows = await this._service.values(this.range)

    if (rows.length === 0) {
      return
    }

    normalizeApplicationHeaders(rows[0]!)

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

    if (!expected || !this.equivalentRow(row, expected)) {
      throw new BusinessError(
        'O destino contém registros incompatíveis com o mapeamento da migração.',
      )
    }

    remaining.delete(expected[0])
  }

  private equivalentRow(
    row: readonly unknown[],
    expected: readonly string[],
  ): boolean {
    return (
      JSON.stringify(normalizeApplicationCells(row)) ===
      JSON.stringify(normalizeApplicationCells(expected))
    )
  }
}

export { SheetsMigrationDestination }
