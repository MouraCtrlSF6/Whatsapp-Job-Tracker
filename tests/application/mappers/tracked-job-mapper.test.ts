import { describe, expect, it } from 'vitest'
import { toTrackedJobDto } from '../../../src/application/mappers/tracked-job-mapper.js'
import { jobSignature } from '../../../src/application/mappers/job-signature-mapper.js'
import { ApplicationStatus } from '../../../src/domain/job-applications/application-status.js'
import { changeForJob, job } from '../../support/fakes.js'

describe('mapeamento de vaga acompanhada', () => {
  it('combina snapshots usando o ID externo como texto e status da candidatura', () => {
    const application = changeForJob(job, 'app')

    expect(toTrackedJobDto(application.after)).toEqual(job)
    expect(jobSignature(job)).not.toBe(
      jobSignature({
        ...job,
        status: ApplicationStatus.Applied,
      }),
    )
    expect(jobSignature({ ...job })).toBe(jobSignature(job))
  })
})
