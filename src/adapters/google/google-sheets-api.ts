import { sheets, auth, type sheets_v4 } from '@googleapis/sheets'

import type { CellUpdate, SheetsApi } from './sheets-job-repository.js'

import type { CellFormat, ColumnFormat } from './sheet-presentation.js'

function rgbColor(hex: string): sheets_v4.Schema$Color {
  return {
    red: parseInt(hex.slice(1, 3), 16) / 255,
    green: parseInt(hex.slice(3, 5), 16) / 255,
    blue: parseInt(hex.slice(5, 7), 16) / 255,
  }
}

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

  async append(
    range: string,
    values: string[][],
    formats: ColumnFormat[] = [],
  ): Promise<void> {
    const response = await this.client.spreadsheets.values.append(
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

    if (!formats.length) {
      return
    }

    const updatedRange = response.data.updates?.updatedRange

    const match = updatedRange?.match(/^(.*)!A(\d+):G(\d+)$/)

    if (!match) {
      throw new Error(
        'Não foi possível identificar a linha gravada para formatá-la.',
      )
    }

    await this.formatCells(
      formats.map(({ column, format }) => ({
        range: `${match[1]}!${String.fromCharCode(65 + column)}${match[2]}:${String.fromCharCode(65 + column)}${match[3]}`,
        format,
      })),
    )
  }

  async update(data: CellUpdate[]): Promise<void> {
    await this.client.spreadsheets.values.batchUpdate(
      {
        spreadsheetId: this.spreadsheetId,
        requestBody: {
          valueInputOption: 'RAW',
          data: data.map(({ range, values }) => ({
            range,
            values,
          })),
        },
      },
      {
        timeout: 20000,
        retry: false,
      },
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
          : []),
    )
  }

  private async formatCells(
    cells: {
      range: string
      format: CellFormat
    }[],
  ): Promise<void> {
    if (!cells.length) {
      return
    }

    const metadata = await this.client.spreadsheets.get(
      {
        spreadsheetId: this.spreadsheetId,
        fields: 'sheets.properties(sheetId,title)',
      },
      {
        timeout: 20000,
        retry: true,
      },
    )

    const requests = cells.map(({ range, format }) => {
      const match = range.match(/^(.*)!([A-G])(\d+)(?::([A-G])(\d+))?$/)

      if (!match) {
        throw new Error('Intervalo inválido para formatação.')
      }

      const title = match[1]!.startsWith("'")
        ? match[1]!.slice(1, -1).replace(/''/g, "'")
        : match[1]!

      const sheetId = metadata.data.sheets?.find(
        (sheet) => sheet.properties?.title === title,
      )?.properties?.sheetId

      if (sheetId === undefined || sheetId === null) {
        throw new Error('A aba gravada não foi encontrada para formatação.')
      }

      const fields = ['userEnteredFormat.textFormat.bold']

      if (format.foreground) {
        fields.push('userEnteredFormat.textFormat.foregroundColorStyle')
      }

      if (format.background) {
        fields.push('userEnteredFormat.backgroundColorStyle')
      }

      return {
        repeatCell: {
          range: {
            sheetId,
            startRowIndex: Number(match[3]) - 1,
            endRowIndex: Number(match[5] ?? match[3]),
            startColumnIndex: match[2]!.charCodeAt(0) - 65,
            endColumnIndex: (match[4] ?? match[2])!.charCodeAt(0) - 64,
          },
          cell: {
            userEnteredFormat: {
              textFormat: {
                bold: format.bold,
                ...(format.foreground
                  ? {
                    foregroundColorStyle: {
                      rgbColor: rgbColor(format.foreground),
                    },
                  }
                  : {}),
              },
              ...(format.background
                ? {
                  backgroundColorStyle: {
                    rgbColor: rgbColor(format.background),
                  },
                }
                : {}),
            },
          },
          fields: fields.join(','),
        },
      }
    })

    await this.client.spreadsheets.batchUpdate(
      {
        spreadsheetId: this.spreadsheetId,
        requestBody: { requests },
      },
      {
        timeout: 20000,
        retry: false,
      },
    )
  }
}

export { GoogleSheetsApi }
