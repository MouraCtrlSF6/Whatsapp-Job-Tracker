import {
  ApplicationStatus,
  Consultancy,
  JobRegion,
} from '../../src/domain/job.js'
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
        values: [['✨ APLICADO']],
        format: {
          bold: true,
          foreground: '#000000',
          background: '#ffe599',
        },
      },
    ])
    await repository.append('Painel', {
      ...job,
      title: '=IMPORTXML("exemplo")',
    })
    expect(transport.append).toHaveBeenCalledWith(
      "'Painel'!A:G",
      [
        [
          job.id,
          '=IMPORTXML("exemplo")',
          '⚽ Brasil',
          job.company,
          'NÃO',
          '🚨 PENDENTE',
          job.link,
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
            background: '#ffffff',
          },
        },
      ],
    )
  })

  it.each([
    [ApplicationStatus.NotApplicable, '#efefef', '#9900ff', '🧐 NÃO SE APLICA'],
    [ApplicationStatus.Pending, '#000000', '#ffffff', '🚨 PENDENTE'],
    [ApplicationStatus.Applied, '#000000', '#ffe599', '✨ APLICADO'],
    [ApplicationStatus.Rejected, '#efefef', '#cc0000', '🤡 NEGATIVA'],
    [ApplicationStatus.Offered, '#000000', '#00ff00', '🎉 POSITIVA'],
  ] as const)(
    'grava e relê o status %s com sua apresentação',
    async (status, foreground, background, displayed) => {
      const transport = api()

      const next = {
        ...job,
        status,
      }

      await new SheetsJobRepository(transport).append('Painel', next)

      const [range, values, formats] = vi.mocked(transport.append).mock
        .calls[0]!

      expect(range).toBe("'Painel'!A:G")
      expect(values[0]![5]).toBe(displayed)
      expect(formats).toContainEqual({
        column: 5,
        format: {
          bold: true,
          foreground,
          background,
        },
      })
      expect(
        parseSheet('Painel', [[...HEADERS], ...values]).records[0]!.job,
      ).toEqual(next)
      expect(
        parseSheet('Painel', [[...HEADERS], ...values]).records[0]!.ref,
      ).toBe(record(next).ref)

      for (const legacyStatus of [status, status.toLocaleUpperCase('pt-BR')]) {
        const legacyCells = JOB_FIELDS.map((field) => next[field])

        legacyCells[5] = legacyStatus

        expect(
          parseSheet('Painel', [[...HEADERS], legacyCells]).records[0]!.job,
        ).toEqual(next)
      }
    },
  )

  it.each([
    [JobRegion.Brazil, '⚽ Brasil'],
    [JobRegion.NorthAmerica, '🍟 América do Norte'],
    [JobRegion.Emea, '🥖 EMEA'],
  ])(
    'formata e relê a região %s e os valores de consultoria',
    async (region, displayed) => {
      for (const consultancy of Object.values(Consultancy)) {
        const transport = api()

        const next = {
          ...job,
          region: region as JobRegion,
          consultancy,
        }

        await new SheetsJobRepository(transport).append('Painel', next)

        const [, values, formats] = vi.mocked(transport.append).mock.calls[0]!

        expect(values[0]![2]).toBe(displayed)
        expect(values[0]![4]).toBe(consultancy.toLocaleUpperCase('pt-BR'))
        expect(formats).toContainEqual({
          column: 4,
          format: { bold: true },
        })
        expect(
          parseSheet('Painel', [[...HEADERS], ...values]).records[0]!.job,
        ).toEqual(next)
      }
    },
  )

  it('aplica a apresentação em edições de região e consultoria sem regravar outros campos', async () => {
    const transport = api()

    await new SheetsJobRepository(transport).update(
      'Painel',
      record(job),
      {
        ...job,
        region: JobRegion.NorthAmerica,
        consultancy: Consultancy.Yes,
      },
    )

    expect(transport.update).toHaveBeenCalledWith([
      {
        range: "'Painel'!C3",
        values: [['🍟 América do Norte']],
        format: undefined,
      },
      {
        range: "'Painel'!E3",
        values: [['SIM']],
        format: { bold: true },
      },
    ])
  })

  it('não grava quando nenhum campo mudou', async () => {
    const transport = api()

    await new SheetsJobRepository(transport).update(
      'Painel',
      record(job),
      job,
    )

    expect(transport.update).not.toHaveBeenCalled()
  })
})
