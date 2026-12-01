import { describe, expect, it } from 'vitest'
import { Spreadsheet } from '../../../src/domain/spreadsheets/spreadsheet.js'
import { Sheet } from '../../../src/domain/spreadsheets/entities/sheet.js'

function spreadsheet() {
  return new Spreadsheet({
    id: 'book',
    title: 'Vagas',
    sheets: [
      {
        id: 0,
        title: 'Dados',
        rows: [['ID', 'Status'], ['001']],
      },
    ],
  })
}

describe('Spreadsheet e Sheet', () => {
  it('isola os dados recebidos e considera a planilha na identidade da aba', () => {
    const rows = [['001']]

    const sheet = new Sheet('book', {
      id: 0,
      title: 'Dados',
      rows,
    })

    rows[0]![0] = 'alterado'

    expect(sheet.rows).toEqual([['001']])
    expect(Object.isFrozen(sheet.rows[0])).toBe(true)
    expect(
      sheet.equals(
        new Sheet('other', {
          id: 0,
          title: 'Dados',
          rows,
        }),
      ),
    ).toBe(false)
    expect(
      sheet.equals(
        new Sheet('book', {
          id: 0,
          title: 'Novo título',
          rows,
        }),
      ),
    ).toBe(true)
  })

  it('atualiza células com coordenadas de base 1 sem modificar snapshots anteriores', () => {
    const book = spreadsheet()

    const previous = book.findSheet(0)!

    book.updateCell(
      0,
      2,
      2,
      'Pendente'
    )
    book.appendRow(0, ['002', false])

    expect(previous.rows).toEqual([['ID', 'Status'], ['001']])
    expect(book.findSheetByTitle('Dados')?.rows).toEqual([
      ['ID', 'Status'],
      ['001', 'Pendente'],
      ['002', false],
    ])
  })

  it.each([
    [0, 1],
    [3, 1],
    [1, 0],
    [1, 3],
    [1.5, 1],
  ])('recusa posição inválida (%s, %s) sem alterar a aba', (row, column) => {
    const book = spreadsheet()

    expect(() => book.updateCell(
      0,
      row,
      column,
      'x'
    )).toThrow()
    expect(book.findSheet(0)?.rows).toEqual([['ID', 'Status'], ['001']])
  })

  it('recusa abas duplicadas, células inválidas e operações em aba desconhecida', () => {
    expect(
      () =>
        new Spreadsheet({
          id: 'x',
          title: 'x',
          sheets: [],
        }),
    ).toThrow()
    expect(
      () =>
        new Spreadsheet({
          id: 'x',
          title: 'x',
          sheets: [
            {
              id: 0,
              title: 'Dados',
              rows: [],
            },
            {
              id: 1,
              title: 'DADOS',
              rows: [],
            },
          ],
        }),
    ).toThrow('únicos')
    expect(
      () =>
        new Sheet('x', {
          id: -1,
          title: 'x',
          rows: [],
        }),
    ).toThrow()
    expect(
      () =>
        new Sheet('x', {
          id: 0,
          title: 'x',
          rows: [[NaN]],
        }),
    ).toThrow()
    expect(() => spreadsheet().appendRow(99, ['x'])).toThrow('não pertence')
    expect(() => spreadsheet().appendRow(0, [])).toThrow()
  })
})
