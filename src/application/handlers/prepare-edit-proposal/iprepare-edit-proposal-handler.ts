import type { IHandler } from '../ihandler.js'
import type { BotReply } from '../../dtos/bot-reply.js'

abstract class IPrepareEditProposalHandler implements IHandler<
  {
    ref: string
    job: unknown
  },
  BotReply
> {
  abstract handle(input: {
    ref: string;
    job: unknown
  }): Promise<BotReply>
}

export { IPrepareEditProposalHandler }
