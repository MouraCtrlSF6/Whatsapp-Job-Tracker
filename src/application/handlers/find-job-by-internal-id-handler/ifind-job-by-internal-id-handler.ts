import type { TrackedJobRecordDto } from '../../dtos/tracked-job-record-dto.js'
import type { IHandler } from '../ihandler.js'

abstract class IFindJobByInternalIdHandler implements IHandler<
  string,
  TrackedJobRecordDto | undefined
> {
  abstract handle(input: string): Promise<TrackedJobRecordDto | undefined>
}

export { IFindJobByInternalIdHandler }
