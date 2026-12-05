import type {
  ProposalKind,
  ProposalState,
} from '../../domain/change-proposals/proposal-values.js'
import type { TrackedJobDto } from './tracked-job-dto.js'
import type { TrackedJobRecordDto } from './tracked-job-record-dto.js'

class ProposalDto {
  readonly code: string

  readonly kind: ProposalKind

  readonly location: string

  readonly next: TrackedJobDto

  readonly before?: TrackedJobRecordDto

  readonly state: ProposalState

  readonly expiresAt: number

  constructor(
    code: string,
    kind: ProposalKind,
    location: string,
    next: TrackedJobDto,
    before: TrackedJobRecordDto | undefined,
    state: ProposalState,
    expiresAt: number,
    public readonly id?: string,
  ) {
    this.code = code
    this.kind = kind
    this.location = location
    this.next = next
    this.before = before
    this.state = state
    this.expiresAt = expiresAt
  }
}

export { ProposalDto }
