import type { IHandler } from '../ihandler.js'
import type { TrackedJobRecordDto } from '../../dtos/tracked-job-record-dto.js'

abstract class IFindJobByExternalIdHandler implements IHandler<
  string,
  TrackedJobRecordDto
> {
  abstract handle(input: string): Promise<TrackedJobRecordDto>
}

export { IFindJobByExternalIdHandler }
