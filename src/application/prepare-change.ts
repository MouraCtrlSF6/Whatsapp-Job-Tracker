import { ProposalKind, ProposalState, ReplyKind } from './enums.js'

import { BusinessError } from '../domain/errors.js'

import {
  createJob,
  duplicateJobs,
  jobSignature,
  type Job,
} from '../domain/job.js'

import type { BotReply, JobRecord, Proposal } from './models.js'

import type {
  Clock,
  CodeGenerator,
  JobRepository,
  ProposalStore,
} from './ports.js'

interface Dependencies {
  jobs: JobRepository
  proposals: ProposalStore
  clock: Clock
  codes: CodeGenerator
}

class PrepareChange {
  constructor(private dependencies: Dependencies) {}

  async create(input: unknown): Promise<BotReply> {
    this.ensureCanPrepare()

    const next = createJob(input)

    const snapshot = await this.dependencies.jobs.read()

    this.ensureUnique(snapshot.records, next)

    return this.propose({
      kind: ProposalKind.Create,
      location: snapshot.location,
      next,
    })
  }

  async edit(request: {
    ref: string
    job: unknown
  }): Promise<BotReply> {
    this.ensureCanPrepare()

    const next = createJob(request.job)

    const snapshot = await this.dependencies.jobs.read()

    const matches = snapshot.records.filter(
      (record) => record.ref === request.ref,
    )

    if (matches.length !== 1) {
      throw new BusinessError(
        'A seleção é ambígua ou a vaga mudou. Consulte novamente.',
      )
    }

    const before = matches[0]!

    if (jobSignature(next) === before.ref) {
      throw new BusinessError('Os dados já estão assim.')
    }

    this.ensureUnique(
      snapshot.records.filter((record) => record.row !== before.row),
      next,
    )

    return this.propose({
      kind: ProposalKind.Edit,
      location: snapshot.location,
      before,
      next,
    })
  }

  private ensureCanPrepare(): void {
    const pending = this.dependencies.proposals.pending()

    if (pending && pending.state !== ProposalState.Prepared) {
      throw new BusinessError(
        'Há uma gravação de resultado incerto. Envie reconciliar antes de outro pedido.',
      )
    }
  }

  private ensureUnique(records: JobRecord[], job: Job): void {
    const existing = duplicateJobs(
      records.map((record) => record.job),
      job,
    )

    if (existing.length) {
      throw new BusinessError(
        'Vaga já cadastrada. Apresente os registros existentes e ofereça uma edição.',
        { existing },
      )
    }
  }

  private propose(
    input: Pick<Proposal, 'kind' | 'location' | 'next' | 'before'>,
  ): BotReply {
    const { proposals, codes, clock } = this.dependencies

    const proposal: Proposal = {
      ...input,
      code: codes.next(),
      expiresAt: clock.now() + 15 * 60000,
      state: ProposalState.Prepared,
    }

    proposals.save(proposal)

    return {
      kind: ReplyKind.Proposal,
      proposal,
    }
  }
}

export { PrepareChange }
