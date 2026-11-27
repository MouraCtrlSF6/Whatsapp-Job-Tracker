import { ApplicationStatus } from '../../src/domain/job.js'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { GoogleSheetsApi } from '../../src/adapters/google/google-sheets-api.js'

const mocks = vi.hoisted(() => ({
  append: vi.fn(async () => ({})),
  batchUpdate: vi.fn(async () => ({})),
  auth: vi.fn(),
}))

vi.mock('@googleapis/sheets', () => ({
  auth: {
    GoogleAuth: class {
      constructor(options: unknown) {
        mocks.auth(options)
      }
    },
  },
  sheets: () => ({
    spreadsheets: {
      values: {
        append: mocks.append,
        batchUpdate: mocks.batchUpdate,
      },
    },
  }),
}))

describe('contrato de gravação Google', () => {
  beforeEach(() => vi.clearAllMocks())
  it('usa apenas escopo Sheets, valores RAW e desativa repetição automática de gravações', async () => {
    const api = new GoogleSheetsApi('test-sheet', './key.json')

    await api.append("'Painel'!A:G", [['00042', '=IMPORTXML("example")']])
    await api.update([
      {
        range: "'Painel'!F3",
        values: [[ApplicationStatus.Applied]],
      },
    ])
    expect(mocks.auth).toHaveBeenCalledWith({
      keyFile: './key.json',
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    })
    expect(mocks.append).toHaveBeenCalledWith(
      expect.objectContaining({
        valueInputOption: 'RAW',
        insertDataOption: 'INSERT_ROWS',
      }),
      {
        timeout: 20000,
        retry: false,
      },
    )
    expect(mocks.batchUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        requestBody: {
          valueInputOption: 'RAW',
          data: [
            {
              range: "'Painel'!F3",
              values: [[ApplicationStatus.Applied]],
            },
          ],
        },
      }),
      {
        timeout: 20000,
        retry: false,
      },
    )
  })
})
