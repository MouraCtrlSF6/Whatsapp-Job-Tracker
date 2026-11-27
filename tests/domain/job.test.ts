import {
  JobRegion,
  Consultancy,
  ApplicationStatus,
} from '../../src/domain/job.js'

import { describe, expect, it } from 'vitest'

import {
  createJob,
  duplicateJobs,
  filterJobs,
  jobSignature,
} from '../../src/domain/job.js'

const validJob = {
  id: '00042',
  title: 'Backend Engineer',
  region: JobRegion.Brazil,
  company: 'Empresa Exemplo',
  consultancy: Consultancy.No,
  status: ApplicationStatus.Pending,
  link: 'https://example.org/jobs/42',
} as const

describe('regras de candidaturas', () => {
  it('preserva IDs externos e permite ausência de ID', () => {
    expect(createJob(validJob).id).toBe('00042')
    expect(
      createJob({
        ...validJob,
        id: undefined,
      }).id,
    ).toBe('')
  })

  it('sugere Pendente e valida campos obrigatórios e valores do template', () => {
    expect(
      createJob({
        ...validJob,
        status: undefined,
      }).status,
    ).toBe(ApplicationStatus.Pending)
    expect(() =>
      createJob({
        ...validJob,
        company: '',
      })).toThrow('company')
    expect(() =>
      createJob({
        ...validJob,
        region: 'Europa',
      })).toThrow('region')
    expect(() =>
      createJob({
        ...validJob,
        link: 'file:///secret',
      })).toThrow('link')
  })

  it('detecta duplicidade por URL normalizada ou ID e empresa', () => {
    const job = createJob(validJob)

    expect(
      duplicateJobs(
        [job],
        createJob({
          ...job,
          link: job.link + '?utm_source=chat#x',
        }),
      ),
    ).toHaveLength(1)
    expect(
      duplicateJobs(
        [job],
        createJob({
          ...job,
          link: 'https://example.net/other',
        }),
      ),
    ).toHaveLength(1)
    expect(
      duplicateJobs(
        [job],
        createJob({
          ...job,
          id: '42',
          link: 'https://example.net/other',
        }),
      ),
    ).toHaveLength(0)
  })

  it('filtra por campos e identifica alterações sem depender da posição da linha', () => {
    const job = createJob(validJob)

    expect(
      filterJobs([job], {
        company: 'empresa',
        status: ApplicationStatus.Pending,
      }),
    ).toHaveLength(1)
    expect(
      filterJobs([job], { status: ApplicationStatus.Applied }),
    ).toHaveLength(0)
    expect(jobSignature(job)).not.toBe(
      jobSignature(
        createJob({
          ...job,
          status: ApplicationStatus.Applied,
        }),
      ),
    )
  })
})

export { validJob }
