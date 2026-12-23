import type { ChangeProposal } from '../../../domain/change-proposals/change-proposal.js'
import { ProposalState } from '../../../domain/change-proposals/proposal-values.js'
import type { IChangeProposalRepository } from '../../../domain/change-proposals/repositories/ichange-proposal-repository.js'
import type { BotReply } from '../../dtos/bot-reply.js'
import { notice } from '../../mappers/bot-reply-mapper.js'
import { ICancelProposalHandler } from './icancel-proposal-handler.js'
import type { IReconcileProposalHandler } from '../reconcile-proposal/ireconcile-proposal-handler.js'

class CancelProposalHandler extends ICancelProposalHandler {
  constructor(
    private readonly _changeProposalRepository: IChangeProposalRepository,
    private readonly _reconcileProposalHandler: IReconcileProposalHandler,
  ) {
    super()
  }

  public async handle(conversationId: string): Promise<BotReply> {
    const pending = (
      await this._changeProposalRepository.findByConversation(conversationId)
    ).filter(({ proposal }) => !proposal.isExpired())

    if (pending.length > 1) {
      return notice('Há mais de uma proposta pendente nesta conversa.')
    }

    const stored = pending[0]
    const proposal = stored?.proposal

    if (!proposal) {
      return this.cancelledNotice()
    }

    if (
      proposal.state === ProposalState.Applying ||
      proposal.state === ProposalState.Uncertain
    ) {
      return this.cancelUncertain(proposal)
    }

    proposal.cancel()
    await this._changeProposalRepository.remove(proposal, stored.version)

    return this.cancelledNotice()
  }

  private cancelledNotice(): BotReply {
    return notice('Proposta cancelada. Nenhuma gravação foi iniciada.')
  }

  private async cancelUncertain(proposal: ChangeProposal): Promise<BotReply> {
    const { conversationId, id, code } = proposal
    const result = await this._reconcileProposalHandler.handle({
      conversationId,
      proposalId: id,
    })

    if (!(await this._changeProposalRepository.findById(conversationId, id))) {
      return result
    }

    return notice(
      `A gravação continua incerta. Confira a planilha e envie encerrar ${code} para liberar novos pedidos sem repetir a operação.`,
    )
  }
}

export { CancelProposalHandler }
