import type { sheets_v4 } from '@googleapis/sheets'
import type { ICellFormat, IColumnFormat } from '../ispreadsheets-service.js'

interface FormattedRange {
  readonly range: string
  readonly format: ICellFormat
}

interface ParsedRange {
  readonly title: string
  readonly startColumn: number
  readonly endColumn: number
  readonly startRow: number
  readonly endRow: number
}

function columnIndex(column: string): number {
  return (
    Array.from(column).reduce(
      (index, letter) => index * 26 + letter.charCodeAt(0) - 64,
      0,
    ) - 1
  )
}

function columnName(index: number): string {
  if (!Number.isSafeInteger(index) || index < 0) {
    throw new Error('Índice de coluna inválido para formatação.')
  }

  let column = index + 1

  let name = ''

  while (column > 0) {
    name = String.fromCharCode(65 + ((column - 1) % 26)) + name
    column = Math.floor((column - 1) / 26)
  }

  return name
}

function parseRange(range: string): ParsedRange {
  const match = range.match(/^(.*)!([A-Z]+)([1-9]\d*)(?::([A-Z]+)([1-9]\d*))?$/)

  if (!match) {
    throw new Error('Intervalo inválido para formatação.')
  }

  const parsed = {
    title: match[1]!,
    startColumn: columnIndex(match[2]!),
    endColumn: columnIndex(match[4] ?? match[2]!) + 1,
    startRow: Number(match[3]) - 1,
    endRow: Number(match[5] ?? match[3]),
  }

  if (
    parsed.startColumn >= parsed.endColumn ||
    parsed.startRow >= parsed.endRow
  ) {
    throw new Error('Intervalo invertido para formatação.')
  }

  return parsed
}

function appendedFormats(
  updatedRange: string | null | undefined,
  formats: readonly IColumnFormat[],
): FormattedRange[] {
  if (!updatedRange) {
    throw new Error(
      'Não foi possível identificar a linha gravada para formatá-la.',
    )
  }

  const written = parseRange(updatedRange)

  return formats.map(({ column, format }) =>
    appendedFormat(
      written,
      column,
      format
    ),
  )
}

function appendedFormat(
  written: ParsedRange,
  column: number,
  format: ICellFormat,
): FormattedRange {
  const name = columnName(column)

  if (column < written.startColumn || column >= written.endColumn) {
    throw new Error('A coluna de formatação não pertence ao intervalo gravado.')
  }

  return {
    range: `${written.title}!${name}${written.startRow + 1}:${name}${written.endRow}`,
    format,
  }
}

function rgbColor(hex: string): sheets_v4.Schema$Color {
  if (!/^#[\da-f]{6}$/i.test(hex)) {
    throw new Error('Cor inválida para formatação.')
  }

  return {
    red: parseInt(hex.slice(1, 3), 16) / 255,
    green: parseInt(hex.slice(3, 5), 16) / 255,
    blue: parseInt(hex.slice(5, 7), 16) / 255,
  }
}

function googleCellFormat(format: ICellFormat): sheets_v4.Schema$CellFormat {
  const result: sheets_v4.Schema$CellFormat = {
    textFormat: { bold: format.bold },
  }

  if (format.foreground) {
    result.textFormat!.foregroundColorStyle = {
      rgbColor: rgbColor(format.foreground),
    }
  }

  if (format.background) {
    result.backgroundColorStyle = { rgbColor: rgbColor(format.background) }
  }

  return result
}

function formatFields(format: ICellFormat): string {
  const fields = ['userEnteredFormat.textFormat.bold']

  if (format.foreground) {
    fields.push('userEnteredFormat.textFormat.foregroundColorStyle')
  }

  if (format.background) {
    fields.push('userEnteredFormat.backgroundColorStyle')
  }

  return fields.join(',')
}

function findSheetId(
  metadata: sheets_v4.Schema$Spreadsheet,
  title: string,
): number {
  const name = title.startsWith("'")
    ? title.slice(1, -1).replace(/''/g, "'")
    : title

  const id = metadata.sheets?.find((sheet) => sheet.properties?.title === name)
    ?.properties?.sheetId

  if (id === undefined || id === null) {
    throw new Error('A aba gravada não foi encontrada para formatação.')
  }

  return id
}

function formatRequest(
  metadata: sheets_v4.Schema$Spreadsheet,
  cell: FormattedRange,
): sheets_v4.Schema$Request {
  const range = parseRange(cell.range)

  return {
    repeatCell: {
      range: {
        sheetId: findSheetId(metadata, range.title),
        startRowIndex: range.startRow,
        endRowIndex: range.endRow,
        startColumnIndex: range.startColumn,
        endColumnIndex: range.endColumn,
      },
      cell: { userEnteredFormat: googleCellFormat(cell.format) },
      fields: formatFields(cell.format),
    },
  }
}

export { appendedFormats, formatRequest }

export type { FormattedRange }
