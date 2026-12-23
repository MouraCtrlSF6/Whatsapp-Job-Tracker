import type { IHandler } from '../ihandler.js'
import type { ProposalDto } from '../../dtos/proposal-dto.js'

abstract class IGetPendingProposalHandler implements IHandler<
  string,
  ProposalDto[]
> {
  public abstract handle(input: string): Promise<ProposalDto[]>
}

export { IGetPendingProposalHandler }
