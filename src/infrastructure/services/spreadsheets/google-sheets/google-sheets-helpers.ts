import type { sheets_v4 } from '@googleapis/sheets'
import type {
  CellValue,
  SheetData,
} from '../../../../domain/spreadsheets/entities/sheet.js'

function requiredText(value: string | null | undefined, field: string): string {
  if (!value?.trim()) {
    throw new Error(`A API do Google não retornou ${field}.`)
  }

  return value
}

function gridSheets(metadata: sheets_v4.Schema$Spreadsheet): SheetData[] {
  return (metadata.sheets ?? [])
    .filter((sheet) => (sheet.properties?.sheetType ?? 'GRID') === 'GRID')
    .map((sheet) => sheetData(sheet.properties))
}

function sheetData(properties?: sheets_v4.Schema$SheetProperties): SheetData {
  if (typeof properties?.sheetId !== 'number') {
    throw new Error('A API do Google não retornou o ID da aba.')
  }

  return {
    id: properties.sheetId,
    title: requiredText(properties.title, 'o título da aba'),
    rows: [],
  }
}

function isCellValue(value: unknown): value is CellValue {
  return (
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  )
}

function cellValue(value: unknown): CellValue {
  if (isCellValue(value)) {
    return value
  }

  throw new Error('A API do Google retornou um valor de célula inválido.')
}

function sheetRows(values?: unknown[][] | null): CellValue[][] {
  return Array.from(values ?? [], (row) => Array.from(row, cellValue))
}

function quoteSheet(title: string): string {
  return `'${title.replace(/'/g, "''")}'`
}

export { requiredText, gridSheets, sheetRows, quoteSheet }
