import type { IHandler } from '../ihandler.js'
import type { TrackedJobDto } from '../../dtos/tracked-job-dto.js'

abstract class IListJobsHandler implements IHandler<
  string | undefined,
  TrackedJobDto[]
> {
  abstract handle(status?: string): Promise<TrackedJobDto[]>
}

export { IListJobsHandler }
