import type { IHandler } from '../ihandler.js'
import type { BotReply } from '../../dtos/bot-reply.js'

type ReconcileProposalInput = {
  readonly conversationId: string
  readonly proposalId?: string
}

abstract class IReconcileProposalHandler implements IHandler<
  ReconcileProposalInput,
  BotReply
> {
  public abstract handle(input: ReconcileProposalInput): Promise<BotReply>
}

export { IReconcileProposalHandler }

export type { ReconcileProposalInput }
