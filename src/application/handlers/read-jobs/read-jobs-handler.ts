import type { IJobApplicationRepository } from '../../../domain/job-applications/repositories/ijob-application-repository.js'
import { jobSignature } from '../../mappers/job-signature-mapper.js'
import { toTrackedJobDto } from '../../mappers/tracked-job-mapper.js'
import { TrackedJobRecordDto } from '../../dtos/tracked-job-record-dto.js'
import { TrackedJobSnapshotDto } from '../../dtos/tracked-job-snapshot-dto.js'
import { IReadJobsHandler } from './iread-jobs-handler.js'

class ReadJobsHandler extends IReadJobsHandler {
  constructor(
    private readonly _applicationRepository: IJobApplicationRepository,
    private readonly _trackingScope: string,
  ) {
    super()
  }

  async handle(): Promise<TrackedJobSnapshotDto> {
    const applications = await this._applicationRepository.list()

    const records = applications.map((application) => {
      const job = toTrackedJobDto(application.snapshot)

      return new TrackedJobRecordDto(
        job,
        jobSignature(job),
        application.id
      )
    })

    return new TrackedJobSnapshotDto(this._trackingScope, records)
  }
}
export { ReadJobsHandler }
