import type { Clock } from '../../../shared-kernel/contracts/clock.js'
import { ProposalState } from '../../../domain/change-proposals/proposal-values.js'
import type { IChangeProposalRepository } from '../../../domain/change-proposals/repositories/ichange-proposal-repository.js'
import { toProposalDto } from '../../mappers/proposal-mapper.js'
import type { ProposalDto } from '../../dtos/proposal-dto.js'

import { IGetPendingProposalHandler } from './iget-pending-proposal-handler.js'

class GetPendingProposalHandler extends IGetPendingProposalHandler {
  constructor(
    private readonly _changeProposalRepository: IChangeProposalRepository,
    private readonly _clock: Clock,
  ) {
    super()
  }

  handle(): ProposalDto | undefined {
    const proposal = this._changeProposalRepository.pending()

    if (!proposal) {
      return undefined
    }

    if (
      proposal.state === ProposalState.Prepared &&
      proposal.isExpired(this._clock.now())
    ) {
      return undefined
    }

    return toProposalDto(proposal)
  }
}

export { GetPendingProposalHandler }
