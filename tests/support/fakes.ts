import type { Clock } from '../../src/shared-kernel/contracts/clock.js'
import type { IRandomCodeGenerator } from '../../src/shared-kernel/contracts/irandom-code-generator.js'
import { ReadJobsHandler } from '../../src/application/handlers/read-jobs/read-jobs-handler.js'

import { QueryJobsHandler } from '../../src/application/handlers/query-jobs/query-jobs-handler.js'

import { ListJobsHandler } from '../../src/application/handlers/list-jobs/list-jobs-handler.js'

import { CountJobsHandler } from '../../src/application/handlers/count-jobs/count-jobs-handler.js'

import { FindJobByExternalIdHandler } from '../../src/application/handlers/find-job-by-external-id/find-job-by-external-id-handler.js'
import { FindJobByInternalIdHandler } from '../../src/application/handlers/find-job-by-internal-id-handler/find-job-by-internal-id-handler.js'

import { FindJobByRefHandler } from '../../src/application/handlers/find-job-by-ref/find-job-by-ref-handler.js'

import { ReconcileProposalHandler } from '../../src/application/handlers/reconcile-proposal/reconcile-proposal-handler.js'

import { PrepareCreateProposalHandler } from '../../src/application/handlers/prepare-create-proposal/prepare-create-proposal-handler.js'

import { PrepareEditProposalHandler } from '../../src/application/handlers/prepare-edit-proposal/prepare-edit-proposal-handler.js'

import { ConfirmProposalHandler } from '../../src/application/handlers/confirm-proposal/confirm-proposal-handler.js'

import { CancelProposalHandler } from '../../src/application/handlers/cancel-proposal/cancel-proposal-handler.js'

import { DismissProposalHandler } from '../../src/application/handlers/dismiss-proposal/dismiss-proposal-handler.js'

import { GetPendingProposalHandler } from '../../src/application/handlers/get-pending-proposal/get-pending-proposal-handler.js'

import type { TrackedJobRecordDto } from '../../src/application/dtos/tracked-job-record-dto.js'

import { ApplicationStatus } from '../../src/domain/job-applications/application-status.js'
import {
  Consultancy,
  JobRegion,
} from '../../src/domain/job-applications/opportunity-values.js'

import { toTrackedJobDto } from '../../src/application/mappers/tracked-job-mapper.js'

import type {
  ChangeProposal,
  ProposalSnapshot,
} from '../../src/domain/change-proposals/change-proposal.js'

import { ChangeProposalFactory } from '../../src/domain/change-proposals/factories/change-proposal-factory.js'

import type { IChangeProposalRepository } from '../../src/domain/change-proposals/repositories/ichange-proposal-repository.js'

import type { ProposedChange } from '../../src/domain/change-proposals/value-objects/proposed-change.js'

import { JobApplicationFactory } from '../../src/domain/job-applications/factories/job-application-factory.js'

import type { JobApplication } from '../../src/domain/job-applications/job-application.js'

import { equivalentOpportunity } from '../../src/domain/job-applications/opportunity-equivalence.js'

import { MessageState } from '../../src/application/enums/message-state.js'

import { TurnRole } from '../../src/application/enums/turn-role.js'

import { jobSignature } from '../../src/application/mappers/job-signature-mapper.js'

import type { TrackedJobDto } from '../../src/application/dtos/tracked-job-dto.js'

import type { HistoryStore } from '../../src/infrastructure/persistence/sqlite/history-store.js'
import type { MessageLedger } from '../../src/infrastructure/persistence/sqlite/message-ledger.js'

import type { ProcessedMessageDto } from '../../src/application/dtos/processed-message-dto.js'

import type { TurnDto } from '../../src/application/dtos/turn-dto.js'

const job: TrackedJobDto = {
  id: '00042',
  title: 'Backend Engineer',
  region: JobRegion.Brazil,
  company: 'Empresa Exemplo',
  consultancy: Consultancy.No,
  status: ApplicationStatus.Pending,
  link: 'https://example.org/jobs/42',
}

const record = (value: TrackedJobDto) => ({
  job: { ...value },
  ref: jobSignature(value),
  applicationId: 'app-' + value.id + value.company + value.link,
})

enum WriteFailure {
  None = 'none',
  Before = 'before',
  After = 'after',
}

type MutableTrackedJobRecord = {
  -readonly [Key in keyof TrackedJobRecordDto]: TrackedJobRecordDto[Key]
}

class MemoryJobs {
  snapshot: {
    location: string
    records: MutableTrackedJobRecord[]
  } = {
    location: 'Painel',
    records: [],
  }

  writes = 0

  failure = WriteFailure.None

  readFailure = false

  readonly queryHandlers

  constructor() {
    const read = new ReadJobsHandler(this.applicationRepository, 'Painel')

    const list = new ListJobsHandler(read)

    this.queryHandlers = {
      read,
      execute: new QueryJobsHandler(read),
      list,
      count: new CountJobsHandler(list),
      findByInternalId: new FindJobByInternalIdHandler(read),
      findByExternalId: new FindJobByExternalIdHandler(read),
      findByRef: new FindJobByRefHandler(read),
    }
  }

  get applicationRepository() {
    return {
      list: async () => this.applications(),
      findById: async (id: string) =>
        this.applications().find((value) => value.id === id),
      findMatching: async (
        candidate: JobApplication['snapshot']['opportunity'],
      ) =>
        this.applications().filter((value) =>
          equivalentOpportunity(value.snapshot.opportunity, candidate),
        ),
      save: async (value: JobApplication) => this.saveApplication(value),
    }
  }

  async read() {
    this.ensureOnline()

    return structuredClone(this.snapshot)
  }

  private ensureOnline() {
    if (this.readFailure) {
      throw new Error('Offline')
    }
  }

  private applications() {
    this.ensureOnline()

    return this.snapshot.records.map((current) =>
      JobApplicationFactory.rehydrate(
        changeForJob(current.job, current.applicationId).after,
      ),
    )
  }

  private saveApplication(value: JobApplication) {
    const previous = this.applications().find((other) => other.id === value.id)

    if (JSON.stringify(previous?.snapshot) === JSON.stringify(value.snapshot)) {
      return
    }

    this.writes++

    if (this.failure === WriteFailure.Before) {
      throw new Error('Timeout')
    }

    const job = toTrackedJobDto(value.snapshot)

    const next = {
      ...record(job),
      applicationId: value.id,
    }

    const current = this.snapshot.records.find(
      (item) => item.applicationId === value.id,
    )

    if (current) {
      Object.assign(current, next)
    } else {
      this.snapshot.records.push(next)
    }

    if (this.failure === WriteFailure.After) {
      throw new Error('Timeout after write')
    }
  }
}

class MemoryState
  implements IChangeProposalRepository, HistoryStore, MessageLedger
{
  proposal?: ProposalSnapshot

  turns: TurnDto[] = []

  messages = new Map<string, ProcessedMessageDto>()

  pending() {
    return this.proposal
      ? ChangeProposalFactory.rehydrate(structuredClone(this.proposal))
      : undefined
  }

  save(proposal: ChangeProposal) {
    this.proposal = structuredClone(proposal.snapshot)
  }

  remove(id: string) {
    if (this.proposal?.id === id) {
      this.proposal = undefined
    }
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

class FakeTime implements Clock, IRandomCodeGenerator {
  time = 1800000000000

  sequence = 0

  private _identity = 0

  ids = { next: () => 'identity-' + ++this._identity }

  now() {
    return this.time
  }

  next() {
    return (++this.sequence).toString(16).padStart(6, '0').toUpperCase()
  }
}

function changeForJob(
  view: TrackedJobDto,
  applicationId: string,
): ProposedChange {
  const application = JobApplicationFactory.create(applicationId, {
    externalId: view.id,
    title: view.title,
    region: view.region,
    company: view.company,
    consultancy: view.consultancy,
    link: view.link,
  })

  application.changeStatus(view.status)

  return { after: application.snapshot }
}

function migrationSource() {
  return {
    opportunitiesTitle: 'Oportunidades',
    applicationsTitle: 'Candidaturas',
    opportunities: [
      {
        id: 'op',
        opportunity: changeForJob(job, 'app').after.opportunity,
      },
    ],
    applications: [
      {
        id: 'app',
        opportunityId: 'op',
        status: job.status,
      },
    ],
  }
}

function createProposalHandlers(
  jobs: MemoryJobs,
  state: MemoryState,
  time: FakeTime,
) {
  const reconcileProposalHandler = new ReconcileProposalHandler(
    jobs.applicationRepository,
    state,
    'Painel',
  )

  const prepareCreateProposalHandler = new PrepareCreateProposalHandler(
    jobs.applicationRepository,
    state,
    time,
    time,
    time.ids,
    'Painel',
    jobs.queryHandlers.read,
  )

  const prepareEditProposalHandler = new PrepareEditProposalHandler(
    jobs.applicationRepository,
    state,
    time,
    time,
    time.ids,
    'Painel',
    jobs.queryHandlers.read,
    jobs.queryHandlers.findByRef,
  )

  const confirmProposalHandler = new ConfirmProposalHandler(
    jobs.applicationRepository,
    state,
    time,
    'Painel',
    reconcileProposalHandler,
  )

  const cancelProposalHandler = new CancelProposalHandler(
    state,
    reconcileProposalHandler,
  )

  const dismissProposalHandler = new DismissProposalHandler(state)

  const getPendingProposalHandler = new GetPendingProposalHandler(state, time)

  return {
    reconcile: reconcileProposalHandler,
    prepareCreate: prepareCreateProposalHandler,
    prepareEdit: prepareEditProposalHandler,
    confirm: confirmProposalHandler,
    cancel: cancelProposalHandler,
    dismiss: dismissProposalHandler,
    getPending: getPendingProposalHandler,
  }
}

export {
  changeForJob,
  migrationSource,
  FakeTime,
  job,
  MemoryJobs,
  MemoryState,
  record,
  WriteFailure,
}

export { createProposalHandlers }
