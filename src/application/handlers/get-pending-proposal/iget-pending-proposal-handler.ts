import type { IHandler } from '../ihandler.js'
import type { ProposalDto } from '../../dtos/proposal-dto.js'

abstract class IGetPendingProposalHandler implements IHandler<
  void,
  ProposalDto | undefined
> {
  abstract handle(): ProposalDto | undefined
}

export { IGetPendingProposalHandler }
