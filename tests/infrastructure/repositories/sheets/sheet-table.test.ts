import { describe, expect, it } from 'vitest'
import { SheetTable } from '../../../../src/infrastructure/repositories/sheets/sheet-table.js'
import { MemorySpreadsheets } from '../../../support/memory-spreadsheets.js'

function setup() {
  const service = new MemorySpreadsheets()

  service.tables.set("Lucas' vagas", [
    ['ID', 'STATUS'],
    ['one', 'Pendente'],
    ['two', 'Pendente'],
  ])

  return {
    service,
    table: new SheetTable(
      service,
      "Lucas' vagas",
      ['ID', 'STATUS']
    ),
  }
}

describe('SheetTable', () => {
  it('relocaliza por ID depois de reordenar e altera somente a célula modificada', async () => {
    const { service, table } = setup()

    service.tables
      .get("Lucas' vagas")!
      .splice(
        1,
        2,
        ['two', 'Pendente'],
        ['one', 'Pendente']
      )

    await table.save('one', ['one', 'Aplicado'])

    expect(service.update).toHaveBeenCalledWith([
      {
        range: "'Lucas'' vagas'!B3",
        values: [['Aplicado']],
      },
    ])
    expect(service.append).not.toHaveBeenCalled()
  })

  it('insere texto literal e produz zero alterações para um registro idêntico', async () => {
    const { service, table } = setup()

    await table.save('one', ['one', 'Pendente'])

    expect(service.update).toHaveBeenCalledWith([])

    await table.save('new', ['new', '=IMPORTXML("example")'])

    expect(service.append).toHaveBeenCalledWith("'Lucas'' vagas'!A:B", [
      ['new', '=IMPORTXML("example")'],
    ])
  })

  it.each([
    [['INVALID', 'STATUS']],
    [
      ['ID', 'STATUS'],
      ['same', 'x'],
      ['same', 'y'],
    ],
    [
      ['ID', 'STATUS'],
      ['one', 42],
    ],
  ])(
    'recusa cabeçalhos, identidades ou tipos inválidos (%j)',
    async (...rows) => {
      const { service, table } = setup()

      service.values.mockResolvedValueOnce(rows)

      await expect(table.read()).rejects.toThrow()
      expect(service.update).not.toHaveBeenCalled()
      expect(service.append).not.toHaveBeenCalled()
    },
  )
})

describe('comparação literal padrão dos cabeçalhos', () => {
  it('não normaliza a capitalização sem um adaptador explícito', async () => {
    const { service, table } = setup()

    service.tables.set("Lucas' vagas", [
      ['id', 'status'],
      ['one', 'Pendente'],
    ])
    await expect(table.read()).rejects.toThrow(
      "Cabeçalhos inválidos na aba Lucas' vagas. Confira os nomes, a quantidade e a ordem das colunas.",
    )
    expect(service.update).not.toHaveBeenCalled()
  })
})

describe('diagnóstico de identidades ausentes', () => {
  it('identifica todas as linhas vazias de ID sem escrever ou descartá-las', async () => {
    const { service, table } = setup()

    service.tables.set("Lucas' vagas", [
      ['ID', 'STATUS'],
      ['', 'Pendente'],
      ['valid', 'Aplicado'],
      ['  ', 'Pendente'],
    ])
    await expect(table.read()).rejects.toThrow(
      "IDs ausentes nas linhas 2, 4 da aba Lucas' vagas.",
    )
    expect(service.append).not.toHaveBeenCalled()
    expect(service.update).not.toHaveBeenCalled()
  })
})
