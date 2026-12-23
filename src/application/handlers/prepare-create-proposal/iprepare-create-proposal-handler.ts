import type { IHandler } from '../ihandler.js'
import type { BotReply } from '../../dtos/bot-reply.js'

type PrepareCreateProposalInput = {
  readonly conversationId: string
  readonly job: unknown
}

abstract class IPrepareCreateProposalHandler implements IHandler<
  PrepareCreateProposalInput,
  BotReply
> {
  public abstract handle(input: PrepareCreateProposalInput): Promise<BotReply>
}

export { IPrepareCreateProposalHandler }

export type { PrepareCreateProposalInput }
