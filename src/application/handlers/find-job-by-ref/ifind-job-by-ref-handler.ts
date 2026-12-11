import type { TrackedJobRecordDto } from '../../dtos/tracked-job-record-dto.js'
import type { IHandler } from '../ihandler.js'

abstract class IFindJobByRefHandler implements IHandler<
  string,
  TrackedJobRecordDto
> {
  abstract handle(input: string): Promise<TrackedJobRecordDto>
}

export { IFindJobByRefHandler }
