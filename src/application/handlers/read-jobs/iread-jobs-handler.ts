import type { IHandler } from '../ihandler.js'
import type { TrackedJobSnapshotDto } from '../../dtos/tracked-job-snapshot-dto.js'

abstract class IReadJobsHandler implements IHandler<
  void,
  TrackedJobSnapshotDto
> {
  abstract handle(): Promise<TrackedJobSnapshotDto>
}

export { IReadJobsHandler }
