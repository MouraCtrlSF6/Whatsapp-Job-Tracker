import type { TrackedJobRecordDto } from './tracked-job-record-dto.js'

class JobQueryResultDto {
  constructor(
    public readonly total: number,
    public readonly records: TrackedJobRecordDto[],
    public readonly limited: boolean,
  ) {}
}

export { JobQueryResultDto }
