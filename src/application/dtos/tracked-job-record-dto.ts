import type { TrackedJobDto } from './tracked-job-dto.js'

class TrackedJobRecordDto {
  constructor(
    public readonly job: TrackedJobDto,
    public readonly ref: string,
    public readonly applicationId: string,
  ) {}
}

export { TrackedJobRecordDto }
