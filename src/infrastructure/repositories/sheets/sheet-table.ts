import { BusinessError } from '../../../domain/errors.js'
import type { ISpreadsheetsService } from '../../services/spreadsheets/ispreadsheets-service.js'

interface TableRecord {
  readonly row: number
  readonly cells: readonly string[]
}

function unchangedHeaders(headers: readonly unknown[]): readonly unknown[] {
  return headers
}

function unchangedCells(cells: readonly string[]): readonly string[] {
  return cells
}

class SheetTable {
  constructor(
    private readonly _service: ISpreadsheetsService,
    private readonly _title: string,
    private readonly _headers: readonly string[],
    private readonly _normalizeHeaders: (
      headers: readonly unknown[],
    ) => readonly unknown[] = unchangedHeaders,
    private readonly _normalizeCells: (
      cells: readonly string[],
    ) => readonly string[] = unchangedCells,
  ) {}

  get range(): string {
    return `'${this._title.replace(/'/g, "''")}'!A:${String.fromCharCode(64 + this._headers.length)}`
  }

  async read(): Promise<TableRecord[]> {
    const rows = await this._service.values(
      `'${this._title.replace(/'/g, "''")}'`,
    )

    const headers = this._normalizeHeaders(rows[0] ?? [])

    if (!this._headers.every((header, index) => headers[index] === header)) {
      throw new BusinessError(
        `Cabeçalhos inválidos na aba ${this._title}. Confira os nomes, a quantidade e a ordem das colunas.`,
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
    const missing = records
      .filter((record) => record.cells[0]?.trim() === '')
      .map((record) => record.row)

    if (missing.length > 0) {
      throw new BusinessError(
        `IDs ausentes nas linhas ${missing.join(', ')} da aba ${this._title}.`,
      )
    }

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
    const previous = this._normalizeCells(before.cells)

    const next = this._normalizeCells(cells)

    return cells.flatMap((value, index) => {
      if (next[index] === previous[index]) {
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
