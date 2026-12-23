import type { IHandler } from '../ihandler.js'
import type { BotReply } from '../../dtos/bot-reply.js'

type PrepareEditProposalInput = {
  readonly conversationId: string
  readonly ref: string
  readonly job: unknown
}

abstract class IPrepareEditProposalHandler implements IHandler<
  PrepareEditProposalInput,
  BotReply
> {
  public abstract handle(input: PrepareEditProposalInput): Promise<BotReply>
}

export { IPrepareEditProposalHandler }

export type { PrepareEditProposalInput }
