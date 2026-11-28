import type { ApplicationStatus, Job } from '../domain/job.js'

import type { LinkReadMethod } from './enums.js'

import type {
  BotReply,
  JobRecord,
  JobSnapshot,
  ProcessedMessage,
  Proposal,
  QueryResult,
  ToolResult,
  Turn,
} from './models.js'

interface JobRepository {
  read(): Promise<JobSnapshot>
  append(location: string, job: Job): Promise<void>
  update(location: string, before: JobRecord, next: Job): Promise<void>
}

interface ProposalStore {
  pending(): Proposal | undefined
  save(proposal: Proposal): void
  clear(): void
}

interface HistoryStore {
  history(): Turn[]
  remember(user: string, assistant: string): void
}

interface MessageLedger {
  claim(id: string):
    | {
      fresh: true
    }
    | {
      fresh: false
      previous: ProcessedMessage
    }
  complete(id: string, reply: string): void
}

interface Clock {
  now(): number
}

interface CodeGenerator {
  next(): string
}

interface Reconciliation {
  execute(): Promise<BotReply>
}

interface LinkReader {
  forMessage?(): LinkReader
  read(link: string): Promise<{
    url: string
    text: string
    method?: LinkReadMethod
    sources?: string[]
  }>
}

interface ToolExecutor {
  forMessage?(): ToolExecutor
  execute(name: string, argumentsValue: unknown): Promise<ToolResult>
}

interface ConversationAgent {
  answer(
    request: {
      text: string
      history: Turn[]
      pending?: Proposal
    },
    tools: ToolExecutor,
  ): Promise<BotReply>
}

interface ReplyPresenter {
  present(reply: BotReply): string
}

interface MessageSender {
  send(destination: string, text: string): Promise<void>
}

interface OperationalLogger {
  error(event: string): void
}

interface ConversationInput {
  reply(text: string): Promise<BotReply>
}

interface DirectJobCommands {
  verify(id: string): Promise<BotReply>
  list(status: string): Promise<BotReply>
  count(status: string): Promise<BotReply>
  setStatus(id: string, status: ApplicationStatus): Promise<BotReply>
}

interface ChangePreparation {
  create(input: unknown): Promise<BotReply>
  edit(request: {
    ref: string
    job: unknown
  }): Promise<BotReply>
}

interface ChangeConfirmation {
  execute(code: string): Promise<BotReply>
}

interface PendingResolution {
  cancel(): Promise<BotReply>
  dismiss(code: string): BotReply
}

interface JobQuery {
  execute(input: unknown): Promise<QueryResult>
}

export type {
  DirectJobCommands,
  JobRepository,
  ProposalStore,
  HistoryStore,
  MessageLedger,
  Clock,
  CodeGenerator,
  Reconciliation,
  LinkReader,
  ToolExecutor,
  ConversationAgent,
  ReplyPresenter,
  MessageSender,
  OperationalLogger,
  ConversationInput,
  ChangePreparation,
  ChangeConfirmation,
  PendingResolution,
  JobQuery,
}

export type { JobSnapshot } from './models.js'
