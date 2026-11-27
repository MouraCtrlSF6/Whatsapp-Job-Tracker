import { sheets, auth, type sheets_v4 } from '@googleapis/sheets'

import type { CellUpdate, SheetsApi } from './sheets-job-repository.js'

class GoogleSheetsApi implements SheetsApi {
  private client: sheets_v4.Sheets

  constructor(
    private spreadsheetId: string,
    keyFile: string,
  ) {
    this.client = sheets({
      version: 'v4',
      auth: new auth.GoogleAuth({
        keyFile,
        scopes: ['https://www.googleapis.com/auth/spreadsheets'],
      }),
    })
  }

  async titles(): Promise<string[]> {
    const response = await this.client.spreadsheets.get(
      {
        spreadsheetId: this.spreadsheetId,
        fields: 'sheets.properties.title',
      },
      {
        timeout: 20000,
        retry: true,
      },
    )

    return (response.data.sheets ?? [])
      .map((sheet) => sheet.properties?.title)
      .filter((title): title is string => Boolean(title))
  }

  async values(range: string): Promise<unknown[][]> {
    const response = await this.client.spreadsheets.values.get(
      {
        spreadsheetId: this.spreadsheetId,
        range,
        valueRenderOption: 'FORMATTED_VALUE',
      },
      {
        timeout: 20000,
        retry: true,
      },
    )

    return response.data.values ?? []
  }

  async append(range: string, values: string[][]): Promise<void> {
    await this.client.spreadsheets.values.append(
      {
        spreadsheetId: this.spreadsheetId,
        range,
        valueInputOption: 'RAW',
        insertDataOption: 'INSERT_ROWS',
        requestBody: { values },
      },
      {
        timeout: 20000,
        retry: false,
      },
    )
  }

  async update(data: CellUpdate[]): Promise<void> {
    await this.client.spreadsheets.values.batchUpdate(
      {
        spreadsheetId: this.spreadsheetId,
        requestBody: {
          valueInputOption: 'RAW',
          data,
        },
      },
      {
        timeout: 20000,
        retry: false,
      },
    )
  }
}

export { GoogleSheetsApi }
