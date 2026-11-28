import {
  ProposalKind,
  ProposalState,
  ReplyKind,
  TurnRole,
  MessageState,
  ToolResultKind,
} from './enums.js'

import type { Job } from '../domain/job.js'

interface JobRecord {
  ref: string
  row: number
  job: Job
}

interface JobSnapshot {
  location: string
  records: JobRecord[]
}

interface Proposal {
  code: string
  kind: ProposalKind
  location: string
  next: Job
  before?: JobRecord
  expiresAt: number
  state: ProposalState
}

type BotReply =
  | {
    kind: ReplyKind.Jobs
    jobs: Job[]
    single: boolean
  }
  | {
    kind: ReplyKind.Notice
    text: string
  }
  | {
    kind: ReplyKind.Proposal
    proposal: Proposal
  }
  | {
    kind: ReplyKind.Committed
    job: Job
  }

const notice = (text: string): BotReply => ({
  kind: ReplyKind.Notice,
  text,
})

interface Turn {
  role: TurnRole
  content: string
}

interface ProcessedMessage {
  state: MessageState
  reply?: string
}

interface IncomingMessage {
  id: string
  replyTo: string
  text: string
}

interface QueryResult {
  total: number
  records: JobRecord[]
  limited: boolean
}

type ToolResult =
  | {
    kind: ToolResultKind.Data
    value: unknown
  }
  | {
    kind: ToolResultKind.Reply
    reply: BotReply
  }

export { notice }

export type {
  JobRecord,
  JobSnapshot,
  Proposal,
  BotReply,
  Turn,
  ProcessedMessage,
  IncomingMessage,
  QueryResult,
  ToolResult,
}
