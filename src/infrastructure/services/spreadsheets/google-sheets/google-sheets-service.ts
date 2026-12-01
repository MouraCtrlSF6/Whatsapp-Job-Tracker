import { auth, sheets, type sheets_v4 } from '@googleapis/sheets'
import { resolve } from 'node:path'
import type { CellValue } from '../../../../domain/spreadsheets/entities/sheet.js'
import type { Spreadsheet } from '../../../../domain/spreadsheets/spreadsheet.js'
import type { ICellUpdate, IColumnFormat } from '../ispreadsheets-service.js'
import { spreadsheetFromGoogle } from './adapters/spreadsheet-from-google.js'
import {
  appendedFormats,
  formatRequest,
  type FormattedRange,
} from './google-sheets-format.js'
import { gridSheets, quoteSheet, sheetRows } from './google-sheets-helpers.js'
import type { IGoogleSheetsService } from './igoogle-sheets-service.js'

const READ_OPTIONS = {
  timeout: 20000,
  retry: true,
}

const WRITE_OPTIONS = {
  timeout: 20000,
  retry: false,
}

function googleAuthentication(
  keyFile = process.env.GOOGLE_APPLICATION_CREDENTIALS,
) {
  if (!keyFile?.trim()) {
    throw new Error(
      'Configuração inválida: GOOGLE_APPLICATION_CREDENTIALS. Consulte .env.example.',
    )
  }

  return new auth.GoogleAuth({
    keyFile: resolve(keyFile),
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  })
}

class GoogleSheetsService implements IGoogleSheetsService {
  private readonly _client: sheets_v4.Sheets

  constructor(
    private readonly _spreadsheetId: string,
    keyFile?: string,
  ) {
    this._client = sheets({
      version: 'v4',
      auth: googleAuthentication(keyFile),
    })
  }

  async read(): Promise<Spreadsheet> {
    const metadata = await this.metadata()

    const tabs = gridSheets(metadata)

    if (tabs.length === 0) {
      throw new Error('A planilha não possui abas de dados compatíveis.')
    }

    const response = await this._client.spreadsheets.values.batchGet(
      {
        spreadsheetId: this._spreadsheetId,
        ranges: tabs.map((sheet) => quoteSheet(sheet.title)),
        majorDimension: 'ROWS',
        valueRenderOption: 'FORMATTED_VALUE',
      },
      READ_OPTIONS,
    )

    return spreadsheetFromGoogle(
      metadata,
      tabs,
      response.data.valueRanges ?? [],
    )
  }

  async titles(): Promise<string[]> {
    return gridSheets(await this.metadata()).map((sheet) => sheet.title)
  }

  async ensureSheet(title: string, headers: readonly string[]): Promise<void> {
    const titles = await this.titles()

    if (!titles.includes(title)) {
      await this._client.spreadsheets.batchUpdate(
        {
          spreadsheetId: this._spreadsheetId,
          requestBody: { requests: [{ addSheet: { properties: { title } } }] },
        },
        WRITE_OPTIONS,
      )
    }

    const rows = await this.values(quoteSheet(title))

    if (rows.length === 0) {
      await this.update([
        {
          range: `${quoteSheet(title)}!A1`,
          values: [[...headers]],
        },
      ])

      return
    }

    this.validateHeaders(rows[0]!, headers)
  }

  private validateHeaders(
    row: readonly CellValue[],
    headers: readonly string[],
  ): void {
    if (
      row.length !== headers.length ||
      !headers.every((header, index) => row[index] === header)
    ) {
      throw new Error(
        'A aba de destino já existe com cabeçalhos incompatíveis.',
      )
    }
  }

  async values(range: string): Promise<CellValue[][]> {
    const response = await this._client.spreadsheets.values.get(
      {
        spreadsheetId: this._spreadsheetId,
        range,
        majorDimension: 'ROWS',
        valueRenderOption: 'FORMATTED_VALUE',
      },
      READ_OPTIONS,
    )

    return sheetRows(response.data.values)
  }

  async append(
    range: string,
    values: string[][],
    formats: IColumnFormat[] = [],
  ): Promise<void> {
    const response = await this._client.spreadsheets.values.append(
      {
        spreadsheetId: this._spreadsheetId,
        range,
        valueInputOption: 'RAW',
        insertDataOption: 'INSERT_ROWS',
        requestBody: { values },
      },
      WRITE_OPTIONS,
    )

    if (!formats.length) {
      return
    }

    await this.formatCells(
      appendedFormats(response.data.updates?.updatedRange, formats),
    )
  }

  async update(data: ICellUpdate[]): Promise<void> {
    if (data.length === 0) {
      return
    }

    await this._client.spreadsheets.values.batchUpdate(
      {
        spreadsheetId: this._spreadsheetId,
        requestBody: {
          valueInputOption: 'RAW',
          data: data.map(({ range, values }) => ({
            range,
            values,
          })),
        },
      },
      WRITE_OPTIONS,
    )

    await this.formatCells(
      data.flatMap(({ range, format }) =>
        format
          ? [
            {
              range,
              format,
            },
          ]
          : [],
      ),
    )
  }

  private async metadata(): Promise<sheets_v4.Schema$Spreadsheet> {
    const response = await this._client.spreadsheets.get(
      {
        spreadsheetId: this._spreadsheetId,
        fields:
          'spreadsheetId,properties.title,sheets.properties(sheetId,title,sheetType)',
      },
      READ_OPTIONS,
    )

    if (response.data.spreadsheetId !== this._spreadsheetId) {
      throw new Error(
        'A API do Google retornou uma planilha diferente da solicitada.',
      )
    }

    return response.data
  }

  private async formatCells(cells: readonly FormattedRange[]): Promise<void> {
    if (cells.length === 0) {
      return
    }

    const metadata = await this.metadata()

    const requests = cells.map((cell) => formatRequest(metadata, cell))

    await this._client.spreadsheets.batchUpdate(
      {
        spreadsheetId: this._spreadsheetId,
        requestBody: { requests },
      },
      WRITE_OPTIONS,
    )
  }
}

export { GoogleSheetsService }
