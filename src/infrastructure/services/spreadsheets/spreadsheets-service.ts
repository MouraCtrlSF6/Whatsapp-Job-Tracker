import type { Spreadsheet } from '../../../domain/spreadsheets/spreadsheet.js'
import { loadConfiguration } from '../../../shared-kernel/config.js'
import { GoogleSheetsService } from './google-sheets/google-sheets-service.js'
import type { IGoogleSheetsService } from './google-sheets/igoogle-sheets-service.js'
import type {
  ICellUpdate,
  IColumnFormat,
  ISpreadsheetsService,
} from './ispreadsheets-service.js'

class SpreadsheetsService implements ISpreadsheetsService {
  private readonly _client: IGoogleSheetsService

  constructor() {
    const config = loadConfiguration()

    this._client = new GoogleSheetsService(config.spreadsheetId)
  }

  ensureSheet(title: string, headers: readonly string[]): Promise<void> {
    return this._client.ensureSheet(title, headers)
  }

  read(): Promise<Spreadsheet> {
    return this._client.read()
  }

  titles(): Promise<string[]> {
    return this._client.titles()
  }

  values(range: string): Promise<unknown[][]> {
    return this._client.values(range)
  }

  append(
    range: string,
    values: string[][],
    formats?: IColumnFormat[],
  ): Promise<void> {
    return this._client.append(
      range,
      values,
      formats
    )
  }

  update(data: ICellUpdate[]): Promise<void> {
    return this._client.update(data)
  }
}

export { SpreadsheetsService }
