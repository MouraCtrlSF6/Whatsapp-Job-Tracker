import type { ChangeProposal } from '../../../domain/change-proposals/change-proposal.js'
import { ProposalState } from '../../../domain/change-proposals/proposal-values.js'
import type { IChangeProposalRepository } from '../../../domain/change-proposals/repositories/ichange-proposal-repository.js'
import type { IJobApplicationRepository } from '../../../domain/job-applications/repositories/ijob-application-repository.js'
import { toProposalDto } from '../../mappers/proposal-mapper.js'
import { ReplyKind } from '../../enums/reply-kind.js'
import type { BotReply } from '../../dtos/bot-reply.js'
import { notice } from '../../mappers/bot-reply-mapper.js'
import { IReconcileProposalHandler } from './ireconcile-proposal-handler.js'

class ReconcileProposalHandler extends IReconcileProposalHandler {
  constructor(
    private readonly _applicationRepository: IJobApplicationRepository,
    private readonly _changeProposalRepository: IChangeProposalRepository,
    private readonly _trackingScope: string,
  ) {
    super()
  }

  async handle(): Promise<BotReply> {
    const proposal = this._changeProposalRepository.pending()

    if (!proposal || proposal.state === ProposalState.Prepared) {
      return notice('Não há gravação incerta para verificar.')
    }

    if (await this.verified(proposal)) {
      proposal.commit()
      this._changeProposalRepository.remove(proposal.id)

      return {
        kind: ReplyKind.Committed,
        job: toProposalDto(proposal).next,
        proposalId: proposal.id,
        proposalKind: proposal.kind,
      }
    }

    proposal.markUncertain()
    this._changeProposalRepository.save(proposal)

    return notice(
      'O resultado da gravação está incerto. Não vou repeti-la automaticamente. Envie reconciliar para consultar novamente, ou confira a planilha antes de cancelar a pendência.',
    )
  }

  private async verified(proposal: ChangeProposal): Promise<boolean> {
    try {
      if (proposal.scope !== this._trackingScope) {
        return false
      }

      const application = await this._applicationRepository.findById(
        proposal.change.after.id,
      )

      return (
        JSON.stringify(application?.snapshot) ===
        JSON.stringify(proposal.change.after)
      )
    } catch {
      /* A failed read must never clear the durable write intent. */
      return false
    }
  }
}

export { ReconcileProposalHandler }
