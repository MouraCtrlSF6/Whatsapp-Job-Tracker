import type { IHandler } from '../ihandler.js'
import type { BotReply } from '../../dtos/bot-reply.js'
import type { ProposalCodeInput } from '../../dtos/proposal-code-input.js'

abstract class IConfirmProposalHandler implements IHandler<
  ProposalCodeInput,
  BotReply
> {
  public abstract handle(input: ProposalCodeInput): Promise<BotReply>
}

export { IConfirmProposalHandler }
