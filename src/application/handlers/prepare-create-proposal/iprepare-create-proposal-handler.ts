import type { IHandler } from '../ihandler.js'
import type { BotReply } from '../../dtos/bot-reply.js'

abstract class IPrepareCreateProposalHandler implements IHandler<
  unknown,
  BotReply
> {
  abstract handle(input: unknown): Promise<BotReply>
}

export { IPrepareCreateProposalHandler }
