import { ProposalState } from '../../../domain/change-proposals/proposal-values.js'
import type { IChangeProposalRepository } from '../../../domain/change-proposals/repositories/ichange-proposal-repository.js'
import { toProposalDto } from '../../mappers/proposal-mapper.js'
import type { ProposalDto } from '../../dtos/proposal-dto.js'

import { IGetPendingProposalHandler } from './iget-pending-proposal-handler.js'

class GetPendingProposalHandler extends IGetPendingProposalHandler {
  constructor(
    private readonly _changeProposalRepository: IChangeProposalRepository,
  ) {
    super()
  }

  public async handle(conversationId: string): Promise<ProposalDto[]> {
    const proposals =
      await this._changeProposalRepository.findByConversation(conversationId)

    return proposals
      .map(({ proposal }) => proposal)
      .filter(
        (proposal) =>
          proposal.state !== ProposalState.Draft && !proposal.isExpired(),
      )
      .map(toProposalDto)
  }
}

export { GetPendingProposalHandler }
