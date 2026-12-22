import type { CellValue } from '../../../../domain/spreadsheets/entities/sheet.js'
import type { Spreadsheet } from '../../../../domain/spreadsheets/spreadsheet.js'
import type { ICellUpdate, IColumnFormat } from '../ispreadsheets-service.js'

interface IGoogleSheetsService {
  read(): Promise<Spreadsheet>
  values(range: string): Promise<CellValue[][]>
  append(
    range: string,
    values: string[][],
    formats?: IColumnFormat[],
  ): Promise<void>
  update(data: ICellUpdate[]): Promise<void>
}

export type { IGoogleSheetsService }
