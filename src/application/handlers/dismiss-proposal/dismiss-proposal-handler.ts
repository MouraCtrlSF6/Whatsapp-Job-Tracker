import { ProposalState } from '../../../domain/change-proposals/proposal-values.js'
import type { IChangeProposalRepository } from '../../../domain/change-proposals/repositories/ichange-proposal-repository.js'
import type { ProposalCodeInput } from '../../dtos/proposal-code-input.js'
import type { BotReply } from '../../dtos/bot-reply.js'
import { notice } from '../../mappers/bot-reply-mapper.js'
import { IDismissProposalHandler } from './idismiss-proposal-handler.js'

class DismissProposalHandler extends IDismissProposalHandler {
  constructor(
    private readonly _changeProposalRepository: IChangeProposalRepository,
  ) {
    super()
  }

  public async handle({
    conversationId,
    code,
  }: ProposalCodeInput): Promise<BotReply> {
    const stored = await this._changeProposalRepository.findByCode(
      conversationId,
      code,
    )
    const proposal = stored?.proposal

    if (
      !proposal ||
      proposal.isExpired() ||
      (proposal.state !== ProposalState.Applying &&
        proposal.state !== ProposalState.Uncertain)
    ) {
      return notice('Não há pendência incerta com esse código.')
    }

    proposal.dismiss(code)
    await this._changeProposalRepository.remove(proposal, stored.version)

    return notice(
      'Pendência encerrada sem repetir a gravação. O resultado anterior não foi confirmado; confira a planilha antes de outro cadastro.',
    )
  }
}

export { DismissProposalHandler }
