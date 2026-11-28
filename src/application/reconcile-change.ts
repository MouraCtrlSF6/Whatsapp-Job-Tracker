import { ProposalState, ReplyKind } from './enums.js'

import { jobSignature } from '../domain/job.js'

import {
  notice,
  type BotReply,
  type JobSnapshot,
  type Proposal,
} from './models.js'

import type { JobRepository, ProposalStore, Reconciliation } from './ports.js'

class ReconcileChange implements Reconciliation {
  constructor(
    private dependencies: {
      jobs: JobRepository
      proposals: ProposalStore
    },
  ) {}

  async execute(): Promise<BotReply> {
    const proposal = this.dependencies.proposals.pending()

    if (!proposal || proposal.state === ProposalState.Prepared) {
      return notice('Não há gravação incerta para verificar.')
    }

    try {
      const snapshot = await this.dependencies.jobs.read()

      if (this.isVerified(snapshot, proposal)) {
        this.dependencies.proposals.clear()

        return {
          kind: ReplyKind.Committed,
          job: proposal.next,
        }
      }
    } catch {
      /* A failed read must never clear the durable write intent. */
    }

    this.dependencies.proposals.save({
      ...proposal,
      state: ProposalState.Uncertain,
    })

    return notice(
      'O resultado da gravação está incerto. Não vou repeti-la automaticamente. Envie reconciliar para consultar novamente, ou confira a planilha antes de cancelar a pendência.',
    )
  }

  private isVerified(snapshot: JobSnapshot, proposal: Proposal): boolean {
    const expected = snapshot.records.filter(
      (record) => record.ref === jobSignature(proposal.next),
    )

    const previousRemains =
      proposal.before &&
      snapshot.records.some((record) => record.ref === proposal.before!.ref)

    return (
      snapshot.location === proposal.location &&
      expected.length === 1 &&
      !previousRemains
    )
  }
}

export { ReconcileChange }
