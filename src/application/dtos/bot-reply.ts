import { ReplyKind } from '../enums/reply-kind.js'
import type { TrackedJobDto } from './tracked-job-dto.js'
import type { ProposalDto } from './proposal-dto.js'
import type { TrackedJobRecordDto } from './tracked-job-record-dto.js'

type BotReply =
  | {
    kind: ReplyKind.Jobs
    jobs: TrackedJobRecordDto[]
    single: boolean
  }
  | {
    kind: ReplyKind.Notice
    text: string
  }
  | {
    kind: ReplyKind.Proposal
    proposal: ProposalDto
  }
  | {
    kind: ReplyKind.Committed
    job: TrackedJobDto
  }

export type { BotReply }
