import type { Spreadsheet } from '../../../domain/spreadsheets/spreadsheet.js'

interface ICellFormat {
  bold: boolean
  foreground?: string
  background?: string
}

interface IColumnFormat {
  column: number
  format: ICellFormat
}

interface ICellUpdate {
  range: string
  values: string[][]
  format?: ICellFormat
}

interface ISpreadsheetsService {
  ensureSheet(title: string, headers: readonly string[]): Promise<void>
  read(): Promise<Spreadsheet>
  titles(): Promise<string[]>
  values(range: string): Promise<unknown[][]>
  append(
    range: string,
    values: string[][],
    formats?: IColumnFormat[],
  ): Promise<void>
  update(data: ICellUpdate[]): Promise<void>
}

export type { ICellFormat, ICellUpdate, IColumnFormat, ISpreadsheetsService }
