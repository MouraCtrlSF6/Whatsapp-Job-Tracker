import type { IHandler } from '../ihandler.js'
import type { BotReply } from '../../dtos/bot-reply.js'

abstract class ICancelProposalHandler implements IHandler<string, BotReply> {
  public abstract handle(input: string): Promise<BotReply>
}

export { ICancelProposalHandler }
