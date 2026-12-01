import { vi } from 'vitest'
import { Spreadsheet } from '../../src/domain/spreadsheets/spreadsheet.js'
import type {
  ICellUpdate,
  ISpreadsheetsService,
} from '../../src/infrastructure/services/spreadsheets/ispreadsheets-service.js'

class MemorySpreadsheets implements ISpreadsheetsService {
  readonly tables = new Map<string, string[][]>()

  readonly ensureSheet = vi.fn(
    async (title: string, headers: readonly string[]) => {
      const rows = this.tables.get(title)

      if (!rows?.length) {
        this.tables.set(title, [[...headers]])

        return
      }

      if (JSON.stringify(rows[0]) !== JSON.stringify(headers)) {
        throw new Error('Cabeçalhos incompatíveis')
      }
    },
  )

  readonly titles = vi.fn(async () => [...this.tables.keys()])

  readonly read = vi.fn(
    async () =>
      new Spreadsheet({
        id: 'test',
        title: 'Test',
        sheets: [...this.tables].map(([title, rows], id) => ({
          id,
          title,
          rows,
        })),
      }),
  )

  readonly values = vi.fn<(range: string) => Promise<unknown[][]>>(
    async (range) => structuredClone(this.table(range)),
  )

  readonly append = vi.fn(async (range: string, rows: string[][]) => {
    this.table(range).push(...structuredClone(rows))
  })

  readonly update = vi.fn(async (changes: ICellUpdate[]) => {
    for (const change of changes) {
      const match = change.range.match(/!([A-Z])(\d+)$/)!

      this.table(change.range)[Number(match[2]) - 1]![
        match[1]!.charCodeAt(0) - 65
      ] = change.values[0]![0]!
    }
  })

  private table(range: string): string[][] {
    const separator = range.lastIndexOf('!')

    const title = (separator === -1 ? range : range.slice(0, separator))
      .replace(/^'|'$/g, '')
      .replaceAll("''", "'")

    const rows = this.tables.get(title)

    if (!rows) {
      throw new Error('Aba simulada ausente: ' + title)
    }

    return rows
  }
}

export { MemorySpreadsheets }
