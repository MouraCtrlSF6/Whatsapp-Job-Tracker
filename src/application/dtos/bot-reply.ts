import { ReplyKind } from '../enums/reply-kind.js'
import type { TrackedJobDto } from './tracked-job-dto.js'
import type { ProposalDto } from './proposal-dto.js'
import type { TrackedJobRecordDto } from './tracked-job-record-dto.js'
import type { MessageCleanupMetadata } from './message-cleanup-metadata.js'
import type { ProposalKind } from '../../domain/change-proposals/proposal-values.js'

type ReplyContent =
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
      proposalId?: string
      proposalKind?: ProposalKind
    }

type BotReply = ReplyContent & {
  cleanup?: MessageCleanupMetadata
}

export type { BotReply }
