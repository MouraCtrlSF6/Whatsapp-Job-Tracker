import {
  JobRegion,
  Consultancy,
  ApplicationStatus,
} from '../../src/domain/job.js'

import { TurnRole, MessageState } from '../../src/application/enums.js'

import { createJob, jobSignature, type Job } from '../../src/domain/job.js'

import type {
  JobRepository,
  JobSnapshot,
  ProposalStore,
  Clock,
  CodeGenerator,
  HistoryStore,
  MessageLedger,
} from '../../src/application/ports.js'

import type {
  Proposal,
  Turn,
  ProcessedMessage,
} from '../../src/application/models.js'

const job = createJob({
  id: '00042',
  title: 'Backend Engineer',
  region: JobRegion.Brazil,
  company: 'Empresa Exemplo',
  consultancy: Consultancy.No,
  status: ApplicationStatus.Pending,
  link: 'https://example.org/jobs/42',
})

const record = (value: Job, row = 3) => ({
  job: { ...value },
  ref: jobSignature(value),
  row,
})

enum WriteFailure {
  None = 'none',
  Before = 'before',
  After = 'after',
}

class MemoryJobs implements JobRepository {
  snapshot: JobSnapshot = {
    location: 'Painel',
    records: [],
  }

  writes = 0

  failure = WriteFailure.None

  readFailure = false

  async read() {
    if (this.readFailure) {
      throw new Error('Offline')
    }

    return structuredClone(this.snapshot)
  }

  async append(location: string, next: Job) {
    this.writes++

    if (this.failure === WriteFailure.Before) {
      throw new Error('Timeout')
    }

    this.snapshot.records.push(record(next, this.snapshot.records.length + 3))

    if (this.failure === WriteFailure.After) {
      throw new Error('Timeout after write')
    }
  }

  async update(
    location: string,
    before: {
      row: number
    },
    next: Job,
  ) {
    this.writes++

    if (this.failure === WriteFailure.Before) {
      throw new Error('Timeout')
    }

    this.snapshot.records = this.snapshot.records.map((current) =>
      current.row === before.row ? record(next, before.row) : current)

    if (this.failure === WriteFailure.After) {
      throw new Error('Timeout after write')
    }
  }
}

class MemoryState implements ProposalStore, HistoryStore, MessageLedger {
  proposal?: Proposal

  turns: Turn[] = []

  messages = new Map<string, ProcessedMessage>()

  pending() {
    return this.proposal ? structuredClone(this.proposal) : undefined
  }

  save(proposal: Proposal) {
    this.proposal = structuredClone(proposal)
  }

  clear() {
    this.proposal = undefined
  }

  history() {
    return structuredClone(this.turns)
  }

  remember(user: string, assistant: string) {
    this.turns.push(
      {
        role: TurnRole.User,
        content: user,
      },
      {
        role: TurnRole.Assistant,
        content: assistant,
      },
    )
  }

  claim(id: string) {
    const previous = this.messages.get(id)

    if (previous) {
      return {
        fresh: false as const,
        previous,
      }
    }

    this.messages.set(id, { state: MessageState.Processing })

    return { fresh: true as const }
  }

  complete(id: string, reply: string) {
    this.messages.set(id, {
      state: MessageState.Done,
      reply,
    })
  }
}

class FakeTime implements Clock, CodeGenerator {
  time = 1800000000000

  sequence = 0

  now() {
    return this.time
  }

  next() {
    return (++this.sequence).toString(16).padStart(6, '0').toUpperCase()
  }
}

export { job, record, WriteFailure, MemoryJobs, MemoryState, FakeTime }
