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

  async handle(): Promise<BotReply> {
    const proposal = this._changeProposalRepository.pending()

    if (!proposal) {
      return this.cancelledNotice()
    }

    if (proposal.state !== ProposalState.Prepared) {
      return this.cancelUncertain(proposal.code)
    }

    proposal.cancel()
    this._changeProposalRepository.remove(proposal.id)

    return this.cancelledNotice()
  }

  private cancelledNotice(): BotReply {
    return notice('Proposta cancelada. Nenhuma gravação foi iniciada.')
  }

  private async cancelUncertain(code: string): Promise<BotReply> {
    const result = await this._reconcileProposalHandler.handle()

    if (!this._changeProposalRepository.pending()) {
      return result
    }

    return notice(
      `A gravação continua incerta. Confira a planilha e envie encerrar ${code} para liberar novos pedidos sem repetir a operação.`,
    )
  }
}

export { CancelProposalHandler }
