import { ApplicationStatus } from '../../src/domain/job.js'
import { describe, expect, it, vi } from 'vitest'
import {
  SheetsJobRepository,
  type SheetsApi,
} from '../../src/adapters/google/sheets-job-repository.js'
import { parseSheet, HEADERS } from '../../src/adapters/google/sheet-mapper.js'
import { JOB_FIELDS } from '../../src/domain/job.js'
import { job, record } from '../support/fakes.js'

const cells = () => JOB_FIELDS.map((field) => job[field])

const guidance = [
  'Identificador da vaga (se houver)',
  'Título da Vaga',
  'Válidos: Brasil',
  'Nome da empresa',
  'Sim ou Não',
  'Válidos: Pendente',
  'Link da vaga',
]

const api = (): SheetsApi => ({
  titles: vi.fn(async () => ['Painel']),
  values: vi.fn(async () => [[...HEADERS], guidance, cells()]),
  append: vi.fn(async () => {}),
  update: vi.fn(async () => {}),
})

describe('adaptador da planilha', () => {
  it('ignora orientação e vazios sem perder posição e ID externo', () => {
    const result = parseSheet('Painel', [[...HEADERS], guidance, [], cells()])

    expect(result.records).toHaveLength(1)
    expect(result.records[0]).toMatchObject({
      row: 4,
      job: { id: '00042' },
    })
    expect(() => parseSheet('Painel', [['OUTRO']])).toThrow('cabeçalhos')
    expect(() =>
      parseSheet('Painel', [[...HEADERS], ['Registro incompleto']])).toThrow('linha 2')
  })

  it('detecta aba única e exige configuração em caso de ambiguidade', async () => {
    const transport = api()

    expect((await new SheetsJobRepository(transport).read()).location).toBe(
      'Painel',
    )
    transport.titles = async () => ['Painel', 'Outra']
    await expect(new SheetsJobRepository(transport).read()).rejects.toThrow(
      'GOOGLE_SHEET_NAME',
    )
    expect(
      (await new SheetsJobRepository(transport, 'Painel').read()).location,
    ).toBe('Painel')
    await expect(
      new SheetsJobRepository(transport, 'Ausente').read(),
    ).rejects.toThrow('não foi encontrada')
  })

  it('atualiza apenas células alteradas e preserva valores literais', async () => {
    const transport = api()

    const repository = new SheetsJobRepository(transport)

    await repository.update(
      "Lucas' vagas",
      record(job),
      {
        ...job,
        status: ApplicationStatus.Applied,
      },
    )
    expect(transport.update).toHaveBeenCalledWith([
      {
        range: "'Lucas'' vagas'!F3",
        values: [[ApplicationStatus.Applied]],
      },
    ])
    await repository.append('Painel', {
      ...job,
      title: '=IMPORTXML("exemplo")',
    })
    expect(transport.append).toHaveBeenCalledWith("'Painel'!A:G", [
      [
        job.id,
        '=IMPORTXML("exemplo")',
        job.region,
        job.company,
        job.consultancy,
        job.status,
        job.link,
      ],
    ])
  })
})
