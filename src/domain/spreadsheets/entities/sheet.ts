import { BusinessError } from '../../errors.js'
import { Entity } from '../../primitives/entity.js'

type CellValue = string | number | boolean

type SheetRow = readonly CellValue[]

interface SheetData {
  readonly id: number
  readonly title: string
  readonly rows: readonly SheetRow[]
}

class Sheet extends Entity<number> {
  private readonly _spreadsheetId: string

  private readonly _title: string

  private readonly _rows: readonly SheetRow[]

  constructor(spreadsheetId: string, data: SheetData) {
    super(data.id)

    this.validateProperties(spreadsheetId, data)
    this._spreadsheetId = spreadsheetId
    this._title = data.title
    this._rows = Object.freeze(
      Array.from(data.rows, (row) => this.copyRow(row)),
    )
  }

  get spreadsheetId(): string {
    return this._spreadsheetId
  }

  get title(): string {
    return this._title
  }

  get rows(): readonly SheetRow[] {
    return this._rows
  }

  override equals(other: unknown): boolean {
    return (
      other instanceof Sheet &&
      super.equals(other) &&
      this.spreadsheetId === other.spreadsheetId
    )
  }

  private validateProperties(spreadsheetId: string, data: SheetData): void {
    if (!spreadsheetId.trim()) {
      throw new BusinessError('Informe a identidade da planilha da aba.')
    }

    this.validateId(data.id)

    if (!data.title.trim()) {
      throw new BusinessError('Informe o título da aba.')
    }
  }

  private validateId(id: number): void {
    if (!Number.isSafeInteger(id) || id < 0) {
      throw new BusinessError('O ID da aba deve ser um inteiro não negativo.')
    }
  }

  private copyRow(row: SheetRow): SheetRow {
    return Object.freeze(Array.from(row, (value) => this.validateCell(value)))
  }

  private validateCell(value: CellValue): CellValue {
    if (
      typeof value !== 'string' &&
      typeof value !== 'boolean' &&
      !(typeof value === 'number' && Number.isFinite(value))
    ) {
      throw new BusinessError(
        'As células devem conter texto, booleano ou número finito.',
      )
    }

    return value
  }
}

export { Sheet }

export type { CellValue, SheetData, SheetRow }
