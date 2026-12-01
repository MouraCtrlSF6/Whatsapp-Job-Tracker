import { resolve } from 'node:path'
import { ApplicationStatus } from '../../../../../src/domain/job-applications/application-status.js'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { GoogleSheetsService } from '../../../../../src/infrastructure/services/spreadsheets/google-sheets/google-sheets-service.js'

const mocks = vi.hoisted(() => ({
  append: vi.fn(async () => ({})),
  batchUpdate: vi.fn(async () => ({})),
  format: vi.fn(async () => ({})),
  get: vi.fn(async () => ({
    data: {
      spreadsheetId: 'test-sheet',
      properties: { title: 'Vagas' },
      sheets: [
        {
          properties: {
            sheetId: 0,
            title: "Lucas' vagas",
          },
        },
      ],
    },
  })),
  auth: vi.fn(),
  valuesGet: vi.fn(async () => ({ data: { values: [['ID']] } })),
  batchGet: vi.fn(async () => ({
    data: { valueRanges: [{ values: [['ID'], ['00042']] }] },
  })),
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
      get: mocks.get,
      batchUpdate: mocks.format,
      values: {
        get: mocks.valuesGet,
        batchGet: mocks.batchGet,
        append: mocks.append,
        batchUpdate: mocks.batchUpdate,
      },
    },
  }),
}))

describe('contrato de gravação Google', () => {
  beforeEach(() => vi.clearAllMocks())

  it('traduz metadados e valores em Spreadsheet sem perder zeros à esquerda', async () => {
    const service = new GoogleSheetsService('test-sheet', './key.json')

    const book = await service.read()

    expect(book.id).toBe('test-sheet')
    expect(book.findSheet(0)?.rows).toEqual([['ID'], ['00042']])
    expect(mocks.batchGet).toHaveBeenCalledWith(
      expect.objectContaining({ valueRenderOption: 'FORMATTED_VALUE' }),
      expect.objectContaining({ retry: true }),
    )
  })

  it('não escreve em aba existente com cabeçalhos incompatíveis', async () => {
    const service = new GoogleSheetsService('test-sheet', './key.json')

    await expect(
      service.ensureSheet("Lucas' vagas", ['OTHER']),
    ).rejects.toThrow('incompatíveis')
    expect(mocks.batchUpdate).not.toHaveBeenCalled()
    expect(mocks.format).not.toHaveBeenCalled()
  })

  it('não faz chamadas para atualização vazia', async () => {
    const service = new GoogleSheetsService('test-sheet', './key.json')

    await service.update([])

    expect(mocks.batchUpdate).not.toHaveBeenCalled()
    expect(mocks.format).not.toHaveBeenCalled()
  })

  it('usa apenas escopo Sheets, valores RAW e desativa repetição automática de gravações', async () => {
    const api = new GoogleSheetsService('test-sheet', './key.json')

    await api.append("'Painel'!A:G", [['00042', '=IMPORTXML("example")']])
    await api.update([
      {
        range: "'Painel'!F3",
        values: [[ApplicationStatus.Applied]],
      },
    ])
    expect(mocks.auth).toHaveBeenCalledWith({
      keyFile: resolve('./key.json'),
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

  it('formata somente as células da linha retornada pelo append RAW', async () => {
    mocks.append.mockResolvedValueOnce({
      data: { updates: { updatedRange: "'Lucas'' vagas'!A12:G12" } },
    })

    const api = new GoogleSheetsService('test-sheet', './key.json')

    await api.append(
      "'Lucas'' vagas'!A:G",
      [
        [
          '00042',
          '=IMPORTXML("example")',
          '⚽ Brasil',
          'Empresa',
          'NÃO',
          '✨ APLICADO',
          'https://example.org',
        ],
      ],
      [
        {
          column: 4,
          format: { bold: true },
        },
        {
          column: 5,
          format: {
            bold: true,
            foreground: '#000000',
            background: '#ffe599',
          },
        },
      ],
    )

    expect(mocks.format).toHaveBeenCalledWith(
      {
        spreadsheetId: 'test-sheet',
        requestBody: {
          requests: [
            {
              repeatCell: {
                range: {
                  sheetId: 0,
                  startRowIndex: 11,
                  endRowIndex: 12,
                  startColumnIndex: 4,
                  endColumnIndex: 5,
                },
                cell: { userEnteredFormat: { textFormat: { bold: true } } },
                fields: 'userEnteredFormat.textFormat.bold',
              },
            },
            {
              repeatCell: {
                range: {
                  sheetId: 0,
                  startRowIndex: 11,
                  endRowIndex: 12,
                  startColumnIndex: 5,
                  endColumnIndex: 6,
                },
                cell: {
                  userEnteredFormat: {
                    textFormat: {
                      bold: true,
                      foregroundColorStyle: {
                        rgbColor: {
                          red: 0,
                          green: 0,
                          blue: 0,
                        },
                      },
                    },
                    backgroundColorStyle: {
                      rgbColor: {
                        red: 1,
                        green: 229 / 255,
                        blue: 153 / 255,
                      },
                    },
                  },
                },
                fields:
                  'userEnteredFormat.textFormat.bold,userEnteredFormat.textFormat.foregroundColorStyle,userEnteredFormat.backgroundColorStyle',
              },
            },
          ],
        },
      },
      {
        timeout: 20000,
        retry: false,
      },
    )
  })

  it('formata edições sem enviar metadados de estilo à API de valores', async () => {
    const api = new GoogleSheetsService('test-sheet', './key.json')

    await api.update([
      {
        range: "'Lucas'' vagas'!E3",
        values: [['SIM']],
        format: { bold: true },
      },
    ])

    expect(mocks.batchUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        requestBody: {
          valueInputOption: 'RAW',
          data: [
            {
              range: "'Lucas'' vagas'!E3",
              values: [['SIM']],
            },
          ],
        },
      }),
      expect.anything(),
    )
    expect(mocks.format).toHaveBeenCalledOnce()
  })

  it.each([undefined, "'Lucas'' vagas'!A12:D12"])(
    'não tenta formatar se a API não identificar as células gravadas (%s)',
    async (updatedRange) => {
      mocks.append.mockResolvedValueOnce({
        data: { updates: { updatedRange } },
      })

      const api = new GoogleSheetsService('test-sheet', './key.json')

      await expect(
        api.append(
          "'Lucas'' vagas'!A:G",
          [['00042']],
          [
            {
              column: 4,
              format: { bold: true },
            },
          ],
        ),
      ).rejects.toThrow()
      expect(mocks.format).not.toHaveBeenCalled()
      expect(mocks.append).toHaveBeenCalledOnce()
    },
  )

  it('propaga falha de formatação sem repetir a inclusão', async () => {
    mocks.append.mockResolvedValueOnce({
      data: { updates: { updatedRange: "'Lucas'' vagas'!A12:G12" } },
    })
    mocks.format.mockRejectedValueOnce(new Error('Falha externa'))

    const api = new GoogleSheetsService('test-sheet', './key.json')

    await expect(
      api.append(
        "'Lucas'' vagas'!A:G",
        [['00042']],
        [
          {
            column: 4,
            format: { bold: true },
          },
        ],
      ),
    ).rejects.toThrow('Falha externa')
    expect(mocks.append).toHaveBeenCalledOnce()
  })
})
