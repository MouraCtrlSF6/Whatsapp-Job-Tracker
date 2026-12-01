import type { IHandler } from '../ihandler.js'
import type { JobQueryResultDto } from '../../dtos/job-query-result-dto.js'

abstract class IQueryJobsHandler implements IHandler<
  unknown,
  JobQueryResultDto
> {
  abstract handle(input: unknown): Promise<JobQueryResultDto>
}

export { IQueryJobsHandler }
