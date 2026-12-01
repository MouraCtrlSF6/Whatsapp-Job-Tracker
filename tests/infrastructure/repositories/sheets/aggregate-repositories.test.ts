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
          job.region,
          job.company,
          job.consultancy,
          job.status,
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
        values: [[ApplicationStatus.Applied]],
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
