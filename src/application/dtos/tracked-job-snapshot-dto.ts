import type { TrackedJobRecordDto } from './tracked-job-record-dto.js'

class TrackedJobSnapshotDto {
  constructor(
    public readonly location: string,
    public readonly records: TrackedJobRecordDto[],
  ) {}
}

export { TrackedJobSnapshotDto }
