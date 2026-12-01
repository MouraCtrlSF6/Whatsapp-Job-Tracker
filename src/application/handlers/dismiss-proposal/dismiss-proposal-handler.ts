import { ProposalState } from '../../../domain/change-proposals/proposal-values.js'
import type { IChangeProposalRepository } from '../../../domain/change-proposals/repositories/ichange-proposal-repository.js'
import type { BotReply } from '../../dtos/bot-reply.js'
import { notice } from '../../mappers/bot-reply-mapper.js'
import { IDismissProposalHandler } from './idismiss-proposal-handler.js'

class DismissProposalHandler extends IDismissProposalHandler {
  constructor(
    private readonly _changeProposalRepository: IChangeProposalRepository,
  ) {
    super()
  }

  handle(code: string): BotReply {
    const proposal = this._changeProposalRepository.pending()

    if (!proposal || !proposal.matchesCode(code)) {
      return notice('Não há pendência incerta com esse código.')
    }

    if (proposal.state === ProposalState.Prepared) {
      return notice('Não há pendência incerta com esse código.')
    }

    proposal.dismiss(code)
    this._changeProposalRepository.remove(proposal.id)

    return notice(
      'Pendência encerrada sem repetir a gravação. O resultado anterior não foi confirmado; confira a planilha antes de outro cadastro.',
    )
  }
}

export { DismissProposalHandler }
