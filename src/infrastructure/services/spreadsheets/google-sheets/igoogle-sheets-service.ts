import type { CellValue } from '../../../../domain/spreadsheets/entities/sheet.js'
import type { Spreadsheet } from '../../../../domain/spreadsheets/spreadsheet.js'
import type { ICellUpdate, IColumnFormat } from '../ispreadsheets-service.js'

interface IGoogleSheetsService {
  ensureSheet(title: string, headers: readonly string[]): Promise<void>
  read(): Promise<Spreadsheet>
  titles(): Promise<string[]>
  values(range: string): Promise<CellValue[][]>
  append(
    range: string,
    values: string[][],
    formats?: IColumnFormat[],
  ): Promise<void>
  update(data: ICellUpdate[]): Promise<void>
}

export type { IGoogleSheetsService }
