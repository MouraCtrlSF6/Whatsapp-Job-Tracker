import { BusinessError } from '../../../domain/errors.js'
import type { ISpreadsheetsService } from '../../services/spreadsheets/ispreadsheets-service.js'

interface TableRecord {
  readonly row: number
  readonly cells: readonly string[]
}

class SheetTable {
  constructor(
    private readonly _service: ISpreadsheetsService,
    private readonly _title: string,
    private readonly _headers: readonly string[],
  ) {}

  get range(): string {
    return `'${this._title.replace(/'/g, "''")}'!A:${String.fromCharCode(64 + this._headers.length)}`
  }

  async read(): Promise<TableRecord[]> {
    const rows = await this._service.values(this.range)

    if (!this._headers.every((header, index) => rows[0]?.[index] === header)) {
      throw new BusinessError(
        `Cabeçalhos inválidos na aba ${this._title}. Execute a migração antes de iniciar.`,
      )
    }

    return this.records(rows)
  }

  async save(id: string, cells: readonly string[]): Promise<void> {
    const records = await this.read()

    const before = records.find((record) => record.cells[0] === id)

    if (!before) {
      await this._service.append(this.range, [[...cells]])

      return
    }

    await this._service.update(this.changes(before, cells))
  }

  private records(rows: unknown[][]): TableRecord[] {
    const records = rows
      .slice(1)
      .map((row, index) => ({
        row: index + 2,
        cells: this._headers.map((_, column) => this.cell(row[column])),
      }))
      .filter((record) => record.cells.some((cell) => cell !== ''))

    this.validateIdentities(records)

    return records
  }

  private validateIdentities(records: readonly TableRecord[]): void {
    const ids = new Set(records.map((record) => record.cells[0]))

    if (ids.size !== records.length) {
      throw new BusinessError(`IDs duplicados na aba ${this._title}.`)
    }
  }

  private cell(value: unknown): string {
    if (value === undefined || value === null) {
      return ''
    }

    if (typeof value !== 'string') {
      throw new BusinessError(
        `As células da aba ${this._title} devem ser texto.`,
      )
    }

    return value
  }

  private changes(before: TableRecord, cells: readonly string[]) {
    return cells.flatMap((value, index) => {
      if (value === before.cells[index]) {
        return []
      }

      return [
        {
          range: `${this.range.split('!').slice(0, -1).join('!')}!${String.fromCharCode(65 + index)}${before.row}`,
          values: [[value]],
        },
      ]
    })
  }
}

export { SheetTable }

export type { TableRecord }
