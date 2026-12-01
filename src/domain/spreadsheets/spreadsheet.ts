import { BusinessError } from '../errors.js'
import { AggregateRoot } from '../primitives/aggregate-root.js'
import {
  Sheet,
  type CellValue,
  type SheetData,
  type SheetRow,
} from './entities/sheet.js'

interface SpreadsheetData {
  readonly id: string
  readonly title: string
  readonly sheets: readonly SheetData[]
}

class Spreadsheet extends AggregateRoot {
  private readonly _title: string

  private _sheets: readonly Sheet[]

  constructor(data: SpreadsheetData) {
    super(data.id)

    if (!data.title.trim()) {
      throw new BusinessError('Informe o título da planilha.')
    }

    if (data.sheets.length === 0) {
      throw new BusinessError('A planilha deve conter ao menos uma aba.')
    }

    this.validateUniqueSheets(data.sheets)
    this._title = data.title
    this._sheets = Object.freeze(
      data.sheets.map((sheet) => new Sheet(this.id, sheet)),
    )
  }

  get title(): string {
    return this._title
  }

  get sheets(): readonly Sheet[] {
    return this._sheets
  }

  findSheet(id: number): Sheet | undefined {
    return this._sheets.find((sheet) => sheet.id === id)
  }

  findSheetByTitle(title: string): Sheet | undefined {
    return this._sheets.find((sheet) => sheet.title === title)
  }

  appendRow(sheetId: number, row: SheetRow): void {
    const sheet = this.requireSheet(sheetId)

    if (row.length === 0) {
      throw new BusinessError(
        'Informe ao menos uma célula para adicionar uma linha.',
      )
    }

    this.replaceRows(sheet, [...sheet.rows, row])
  }

  updateCell(
    sheetId: number,
    row: number,
    column: number,
    value: CellValue,
  ): void {
    const sheet = this.requireSheet(sheetId)

    this.validateRowPosition(row, sheet.rows.length)
    this.validateColumnPosition(column, sheet.rows)

    const currentRow = sheet.rows[row - 1]!

    const nextRow = Array.from(
      { length: Math.max(currentRow.length, column) },
      (_, index) => (index === column - 1 ? value : (currentRow[index] ?? '')),
    )

    this.replaceRows(
      sheet,
      sheet.rows.map((cells, index) => (index === row - 1 ? nextRow : cells)),
    )
  }

  private validateUniqueSheets(sheets: readonly SheetData[]): void {
    const ids = new Set(sheets.map((sheet) => sheet.id))

    const titles = new Set(sheets.map((sheet) => sheet.title.toLowerCase()))

    if (ids.size !== sheets.length || titles.size !== sheets.length) {
      throw new BusinessError(
        'As abas devem ter IDs e títulos únicos na planilha.',
      )
    }
  }

  private validateRowPosition(row: number, rowCount: number): void {
    if (!Number.isSafeInteger(row) || row < 1 || row > rowCount) {
      throw new BusinessError(
        'Informe uma linha existente e uma coluna positiva.',
      )
    }
  }

  private validateColumnPosition(
    column: number,
    rows: readonly SheetRow[],
  ): void {
    if (!Number.isSafeInteger(column) || column < 1) {
      throw new BusinessError(
        'Informe uma linha existente e uma coluna positiva.',
      )
    }

    const width = rows.reduce(
      (maximum, cells) => Math.max(maximum, cells.length),
      0,
    )

    if (column > width) {
      throw new BusinessError(
        'A coluna deve pertencer aos dados carregados da aba.',
      )
    }
  }

  private requireSheet(id: number): Sheet {
    const sheet = this.findSheet(id)

    if (!sheet) {
      throw new BusinessError('A aba não pertence à planilha.')
    }

    return sheet
  }

  private replaceRows(sheet: Sheet, rows: readonly SheetRow[]): void {
    const next = new Sheet(this.id, {
      id: sheet.id,
      title: sheet.title,
      rows,
    })

    this._sheets = Object.freeze(
      this._sheets.map((current) => (current.id === sheet.id ? next : current)),
    )
  }
}

export { Spreadsheet }

export type { SpreadsheetData }
