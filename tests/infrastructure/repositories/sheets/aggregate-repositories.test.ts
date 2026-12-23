import {
  LOCALIZED_APPLICATION_HEADERS,
  normalizeApplicationHeaders,
} from '../../../../src/infrastructure/repositories/sheets/adapters/application-headers.js'
import { normalizeApplicationCells } from '../../../../src/infrastructure/repositories/sheets/adapters/application-cell.js'
import {
  Consultancy,
  JobRegion,
} from '../../../../src/domain/job-applications/opportunity-values.js'
import {
  REGION_PREFIXES,
  STATUS_PREFIXES,
} from '../../../../src/shared-kernel/constants/job-presentation-constants.js'
import {
  TEST_CONVERSATION,
  MemoryState,
  SequenceCodes,
} from '../../../support/fakes.js'
import { ReadJobsHandler } from '../../../../src/application/handlers/read-jobs/read-jobs-handler.js'
import { FindJobByRefHandler } from '../../../../src/application/handlers/find-job-by-ref/find-job-by-ref-handler.js'
import { PrepareEditProposalHandler } from '../../../../src/application/handlers/prepare-edit-proposal/prepare-edit-proposal-handler.js'
import { ConfirmProposalHandler } from '../../../../src/application/handlers/confirm-proposal/confirm-proposal-handler.js'
import { ReconcileProposalHandler } from '../../../../src/application/handlers/reconcile-proposal/reconcile-proposal-handler.js'
import { ReplyKind } from '../../../../src/application/enums/reply-kind.js'
import { describe, expect, it } from 'vitest'
import { SheetsJobApplicationRepository } from '../../../../src/infrastructure/repositories/sheets/sheets-job-application-repository.js'
import {
  APPLICATION_HEADERS,
  applicationToRow,
} from '../../../../src/infrastructure/repositories/sheets/adapters/application-row.js'
import { JobApplicationFactory } from '../../../../src/domain/job-applications/factories/job-application-factory.js'
import { ApplicationStatus } from '../../../../src/domain/job-applications/application-status.js'
import { changeForJob, job } from '../../../support/fakes.js'
import { MemorySpreadsheets } from '../../../support/memory-spreadsheets.js'
function setup() {
  const service = new MemorySpreadsheets()

  service.tables.set('CandidaturasV2', [[...APPLICATION_HEADERS]])

  const repository = new SheetsJobApplicationRepository(service)

  const application = JobApplicationFactory.rehydrate(
    changeForJob(job, 'app').after,
  )

  return {
    service,
    repository,
    application,
  }
}

describe('repository de candidaturas completas em Sheets', () => {
  it('persiste oito colunas com identidade estável e zeros no ID externo', async () => {
    const { service, repository, application } = setup()

    await repository.save(application)
    expect(service.append).toHaveBeenCalledExactlyOnceWith(
      "'CandidaturasV2'!A:H",
      [
        [
          'app',
          '00042',
          job.title,
          '⚽ Brasil',
          job.company,
          'NÃO',
          '🚨 PENDENTE',
          job.link,
        ],
      ],
    )
    expect((await repository.findById('app'))?.snapshot).toEqual(
      application.snapshot,
    )
    expect(
      (await repository.findMatching(application.snapshot.opportunity))[0]?.id,
    ).toBe('app')
    expect(await repository.findById('missing')).toBeUndefined()
  })
  it('recusa duplicidade por link canônico ou ID e empresa, antes de escrever', async () => {
    const { service, repository, application } = setup()

    await repository.save(application)

    for (const opportunity of [
      {
        ...application.snapshot.opportunity,
        link: job.link + '?utm_source=chat',
      },
      {
        ...application.snapshot.opportunity,
        company: job.company.toUpperCase(),
        link: 'https://other.org/jobs/42',
      },
    ]) {
      await expect(
        repository.save(JobApplicationFactory.create('other', opportunity)),
      ).rejects.toThrow('Já existe')
    }

    expect(service.append).toHaveBeenCalledTimes(1)
  })
  it('grava STATUS e título em uma operação somente com células diferentes após reordenação', async () => {
    const { service, repository, application } = setup()

    const other = JobApplicationFactory.rehydrate(
      changeForJob(
        {
          ...job,
          id: 'other',
          link: 'https://example.org/other',
        },
        'other',
      ).after,
    )

    service.tables.set('CandidaturasV2', [
      [...APPLICATION_HEADERS],
      applicationToRow(other),
      applicationToRow(application),
    ])
    application.revise(ApplicationStatus.Applied, {
      ...application.snapshot.opportunity,
      title: 'Novo título',
    })
    await repository.save(application)
    expect(service.update).toHaveBeenCalledExactlyOnceWith([
      {
        range: "'CandidaturasV2'!C3",
        values: [['Novo título']],
      },
      {
        range: "'CandidaturasV2'!G3",
        values: [['✨ APLICADO']],
      },
    ])
    expect((await repository.findById('app'))?.snapshot).toEqual(
      application.snapshot,
    )
  })
  it('recusa IDs repetidos, cabeçalhos antigos, valores inválidos e duplicidade manual', async () => {
    const { service, repository, application } = setup()

    const row = applicationToRow(application)

    service.tables.set('CandidaturasV2', [[...APPLICATION_HEADERS], row, row])
    await expect(repository.list()).rejects.toThrow('IDs duplicados')
    service.tables.set('CandidaturasV2', [
      ['APPLICATION_ID', 'OPPORTUNITY_ID', 'STATUS'],
    ])
    await expect(repository.list()).rejects.toThrow('Cabeçalhos')
    service.tables.set('CandidaturasV2', [
      [...APPLICATION_HEADERS],
      [...row.slice(0, 6), 'Inválido', job.link],
    ])
    await expect(repository.list()).rejects.toThrow('status')
    service.tables.set('CandidaturasV2', [
      [...APPLICATION_HEADERS],
      row,
      ['other', ...row.slice(1)],
    ])
    await expect(repository.list()).rejects.toThrow('Já existe')
    expect(service.append).not.toHaveBeenCalled()
  })
})

describe('adaptação dos cabeçalhos e valores', () => {
  it.each([
    [...LOCALIZED_APPLICATION_HEADERS],
    LOCALIZED_APPLICATION_HEADERS.map(
      (header) =>
        ' ' + header.normalize('NFD').toLocaleLowerCase('pt-BR') + ' ',
    ),
    APPLICATION_HEADERS.map((header) => ' ' + header.toLowerCase() + ' '),
  ])(
    'lê cabeçalhos compatíveis sem reescrever a planilha (%j)',
    async (...headers) => {
      const { service, repository, application } = setup()

      const rows = [headers, applicationToRow(application)]

      service.tables.set('CandidaturasV2', rows)
      expect((await repository.findById('app'))?.snapshot).toEqual(
        application.snapshot,
      )
      expect(service.tables.get('CandidaturasV2')).toEqual(rows)
      expect(service.update).not.toHaveBeenCalled()
      expect(service.append).not.toHaveBeenCalled()
    },
  )
  it.each([
    ['ID', 'TÍTULO', 'REGIÃO', 'EMPRESA', 'CONSULTORIA', 'STATUS', 'LINK'],
    [
      'ID',
      'ID EXTERNO',
      'EMPRESA',
      'REGIÃO',
      'TÍTULO',
      'CONSULTORIA',
      'STATUS',
      'LINK',
    ],
    [
      'ID',
      'ID',
      'TÍTULO',
      'REGIÃO',
      'EMPRESA',
      'CONSULTORIA',
      'STATUS',
      'LINK',
    ],
    [
      'ID',
      'OUTRO',
      'TÍTULO',
      'REGIÃO',
      'EMPRESA',
      'CONSULTORIA',
      'STATUS',
      'LINK',
    ],
    [...LOCALIZED_APPLICATION_HEADERS, 'EXTRA'],
  ])(
    'recusa headers ausentes, trocados, duplicados ou desconhecidos (%j)',
    async (...headers) => {
      expect(() => normalizeApplicationHeaders(headers)).toThrow('Cabeçalhos')

      const { service, repository } = setup()

      service.tables.set('CandidaturasV2', [headers])
      await expect(repository.list()).rejects.toThrow('Cabeçalhos')
      expect(service.append).not.toHaveBeenCalled()
      expect(service.update).not.toHaveBeenCalled()
    },
  )
  it('normaliza todos os valores permitidos sem modificar IDs, títulos, empresas e links', () => {
    const { application } = setup()

    const row = applicationToRow(application)

    for (const status of Object.values(ApplicationStatus)) {
      for (const label of [
        status,
        status.toUpperCase(),
        STATUS_PREFIXES[status] + ' ' + status.toUpperCase(),
      ]) {
        expect(
          normalizeApplicationCells([
            ...row.slice(0, 6),
            ' ' + label.normalize('NFD') + ' ',
            row[7]!,
          ])[6],
        ).toBe(status)
      }
    }

    for (const region of Object.values(JobRegion)) {
      for (const label of [
        region,
        region.toUpperCase(),
        REGION_PREFIXES[region] + ' ' + region,
      ]) {
        const input = [...row]

        input[3] = ' ' + label.normalize('NFD') + ' '
        expect(normalizeApplicationCells(input)[3]).toBe(region)
      }
    }

    for (const consultancy of Object.values(Consultancy)) {
      const input = [...row]

      input[5] = consultancy.toUpperCase()
      expect(normalizeApplicationCells(input)[5]).toBe(consultancy)
    }

    const normalized = normalizeApplicationCells(row)

    for (const index of [0, 1, 2, 4, 7]) {
      expect(normalized[index]).toBe(row[index])
    }

    expect(normalized[1]).toBe('00042')
  })
  it.each([
    [3, '🎉 Brasil'],
    [3, '⚽ EMEA'],
    [5, '🚨 SIM'],
    [6, '🎉 PENDENTE'],
    [6, '🚨 POSITIVA'],
    [6, '🚀 APLICADO'],
    [6, '*PENDENTE*'],
  ])(
    'recusa decoração desconhecida ou contraditória na coluna %s',
    (column, value) => {
      const { application } = setup()

      const row: unknown[] = applicationToRow(application)

      row[Number(column)] = value
      expect(() => normalizeApplicationCells(row)).toThrow('Campo inválido')
    },
  )
  it('preserva as células semanticamente iguais e altera somente status após reordenação', async () => {
    const { service, repository, application } = setup()

    const row = [
      'app',
      '00042',
      job.title,
      ' brasil ',
      job.company,
      'não',
      'PENDENTE',
      job.link,
    ]

    const other = [
      'other',
      '0043',
      'Outro',
      '🥖 EMEA',
      'Outra empresa',
      'SIM',
      '🧐 NÃO SE APLICA',
      'https://example.org/43',
    ]

    const rows = [[...LOCALIZED_APPLICATION_HEADERS], other, row]

    service.tables.set('CandidaturasV2', rows)
    await repository.save(application)
    expect(service.update).toHaveBeenLastCalledWith([])
    expect(rows[2]).toEqual(row)
    application.changeStatus(ApplicationStatus.Applied)
    await repository.save(application)
    expect(service.update).toHaveBeenLastCalledWith([
      {
        range: "'CandidaturasV2'!G3",
        values: [['✨ APLICADO']],
      },
    ])
    expect(rows[2]).toEqual([
      'app',
      '00042',
      job.title,
      ' brasil ',
      job.company,
      'não',
      '✨ APLICADO',
      job.link,
    ])
    expect(rows[0]).toEqual(LOCALIZED_APPLICATION_HEADERS)
    expect(service.append).not.toHaveBeenCalled()
  })
  it('confirma e reconcilia snapshots canônicos mesmo com mudança apenas da apresentação', async () => {
    const { service, repository, application } = setup()

    const rows = [
      [...LOCALIZED_APPLICATION_HEADERS],
      applicationToRow(application),
    ]

    service.tables.set('CandidaturasV2', rows)

    const state = new MemoryState()

    const codes = new SequenceCodes()

    const read = new ReadJobsHandler(repository, 'Painel')

    const prepare = new PrepareEditProposalHandler(
      repository,
      state,
      codes,
      codes.ids,
      'Painel',
      read,
      new FindJobByRefHandler(read),
    )

    const reconcile = new ReconcileProposalHandler(repository, state, 'Painel')

    const confirm = new ConfirmProposalHandler(
      repository,
      state,
      'Painel',
      reconcile,
    )

    const record = (await read.handle()).records[0]!

    await prepare.handle({
      conversationId: TEST_CONVERSATION,
      ref: record.ref,
      job: {
        ...job,
        status: ApplicationStatus.Applied,
      },
    })
    rows[1]![3] = 'BRASIL'
    rows[1]![6] = 'pendente'

    const update = service.update.getMockImplementation()!

    service.update.mockImplementationOnce(async (changes) => {
      await update(changes)

      throw new Error('Timeout após escrita')
    })
    expect(
      await confirm.handle({
        conversationId: TEST_CONVERSATION,
        code: (await state.getPending(TEST_CONVERSATION))!.code!,
      }),
    ).toMatchObject({
      kind: ReplyKind.Committed,
      job: {
        ...job,
        status: ApplicationStatus.Applied,
      },
    })
    expect(service.update).toHaveBeenCalledExactlyOnceWith([
      {
        range: "'CandidaturasV2'!G2",
        values: [['✨ APLICADO']],
      },
    ])
    expect(await state.getPending(TEST_CONVERSATION)).toBeUndefined()
    expect(rows[1]![3]).toBe('BRASIL')
  })
})

describe('diagnóstico das células inválidas', () => {
  it('informa a linha do valor inválido sem exibir o conteúdo do registro', async () => {
    const { service, repository, application } = setup()

    const invalid = applicationToRow(application)

    invalid[3] = 'Válidos: Brasil, América do Norte, EMEA'
    service.tables.set('CandidaturasV2', [
      [...LOCALIZED_APPLICATION_HEADERS],
      [],
      invalid,
    ])
    await expect(repository.list()).rejects.toThrow(
      'Campo inválido na planilha: region. Linha 3 da planilha.',
    )
    expect(service.append).not.toHaveBeenCalled()
    expect(service.update).not.toHaveBeenCalled()
  })
})
