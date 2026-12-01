import { BusinessError } from '../../../domain/errors.js'
import { ApplicationStatus } from '../../../domain/job-applications/application-status.js'
import type { TrackedJobRecordDto } from '../../dtos/tracked-job-record-dto.js'
import { IListJobsHandler } from './ilist-jobs-handler.js'
import type { IReadJobsHandler } from '../read-jobs/iread-jobs-handler.js'

class ListJobsHandler extends IListJobsHandler {
  constructor(private readonly _readJobsHandler: IReadJobsHandler) {
    super()
  }

  async handle(status = ''): Promise<TrackedJobRecordDto[]> {
    const selectedStatus = this.selectedStatus(status)

    return (await this._readJobsHandler.handle()).records.filter(
      (record) => !selectedStatus || record.job.status === selectedStatus,
    )
  }

  private selectedStatus(status: string): ApplicationStatus | undefined {
    const filter = status.trim().toLocaleLowerCase('pt-BR')

    const selected = Object.values(ApplicationStatus).find(
      (value) => value.toLocaleLowerCase('pt-BR') === filter,
    )

    if (filter && !selected) {
      throw new BusinessError(
        `Status inválido. Use: ${Object.values(ApplicationStatus).join(', ')}.`,
      )
    }

    return selected
  }
}

export { ListJobsHandler }
