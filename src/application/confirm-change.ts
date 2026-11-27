import { ProposalState, ProposalKind } from './enums.js'

import { duplicateJobs } from '../domain/job.js'

import {
  notice,
  type BotReply,
  type JobRecord,
  type JobSnapshot,
  type Proposal,
} from './models.js'

import type {
  Clock,
  JobRepository,
  ProposalStore,
  Reconciliation,
} from './ports.js'

interface Dependencies {
  jobs: JobRepository
  proposals: ProposalStore
  clock: Clock
  reconcile: Reconciliation
}

class ConfirmChange {
  constructor(private dependencies: Dependencies) {}

  async execute(code: string): Promise<BotReply> {
    const { proposals, clock, reconcile, jobs } = this.dependencies

    const proposal = proposals.pending()

    if (!proposal) {
      return notice('Não há alteração pendente.')
    }

    if (proposal.code !== code.toUpperCase()) {
      return notice(
        'Código diferente da proposta atual. Confira a última proposta.',
      )
    }

    if (proposal.state !== ProposalState.Prepared) {
      return reconcile.execute()
    }

    if (proposal.expiresAt <= clock.now()) {
      return this.expire()
    }

    const snapshot = await jobs.read()

    const target = this.locateTarget(snapshot, proposal)

    if (!this.canApply(
      snapshot,
      proposal,
      target,
    )) {
      return this.conflict()
    }

    await this.apply(proposal, target)

    return reconcile.execute()
  }

  private locateTarget(
    snapshot: JobSnapshot,
    proposal: Proposal,
  ): JobRecord | undefined {
    const matches = snapshot.records.filter(
      (record) => record.ref === proposal.before?.ref,
    )

    return matches.length === 1 ? matches[0] : undefined
  }

  private canApply(
    snapshot: JobSnapshot,
    proposal: Proposal,
    target?: JobRecord,
  ): boolean {
    if (
      snapshot.location !== proposal.location ||
      (proposal.kind === ProposalKind.Edit && !target)
    ) {
      return false
    }

    const otherJobs = snapshot.records
      .filter((record) => record.row !== target?.row)
      .map((record) => record.job)

    return duplicateJobs(otherJobs, proposal.next).length === 0
  }

  private async apply(proposal: Proposal, target?: JobRecord): Promise<void> {
    const { proposals, jobs } = this.dependencies

    // This must be durable before any external write starts, including across restarts.
    proposals.save({
      ...proposal,
      state: ProposalState.Applying,
    })

    try {
      if (!target) {
        await jobs.append(proposal.location, proposal.next)

        return
      }

      await jobs.update(
        proposal.location,
        target,
        proposal.next,
      )
    } catch {
      proposals.save({
        ...proposal,
        state: ProposalState.Uncertain,
      })
    }
  }

  private expire(): BotReply {
    this.dependencies.proposals.clear()

    return notice('A proposta expirou. Peça novamente o cadastro ou a edição.')
  }

  private conflict(): BotReply {
    this.dependencies.proposals.clear()

    return notice(
      'A planilha mudou ou há duplicidade. Nada foi gravado por esta confirmação. Consulte novamente para preparar outra proposta.',
    )
  }
}

export { ConfirmChange }
