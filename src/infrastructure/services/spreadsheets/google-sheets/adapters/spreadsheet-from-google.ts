import type { sheets_v4 } from '@googleapis/sheets'
import type { SheetData } from '../../../../../domain/spreadsheets/entities/sheet.js'
import { Spreadsheet } from '../../../../../domain/spreadsheets/spreadsheet.js'
import { requiredText, sheetRows } from '../google-sheets-helpers.js'

function spreadsheetFromGoogle(
  metadata: sheets_v4.Schema$Spreadsheet,
  sheets: readonly SheetData[],
  ranges: readonly sheets_v4.Schema$ValueRange[],
): Spreadsheet {
  if (sheets.length !== ranges.length) {
    throw new Error('A API do Google não retornou os dados de todas as abas.')
  }

  return new Spreadsheet({
    id: requiredText(metadata.spreadsheetId, 'o ID da planilha'),
    title: requiredText(metadata.properties?.title, 'o título da planilha'),
    sheets: sheets.map((sheet, index) => ({
      ...sheet,
      rows: sheetRows(ranges[index]!.values),
    })),
  })
}

export { spreadsheetFromGoogle }
