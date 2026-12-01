import type { IHandler } from '../ihandler.js'
import type { TrackedJobRecordDto } from '../../dtos/tracked-job-record-dto.js'

abstract class IListJobsHandler implements IHandler<
  string | undefined,
  TrackedJobRecordDto[]
> {
  abstract handle(status?: string): Promise<TrackedJobRecordDto[]>
}

export { IListJobsHandler }
