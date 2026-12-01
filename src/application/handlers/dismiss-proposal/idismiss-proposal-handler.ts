import type { IHandler } from '../ihandler.js'
import type { BotReply } from '../../dtos/bot-reply.js'

abstract class IDismissProposalHandler implements IHandler<string, BotReply> {
  abstract handle(input: string): BotReply
}

export { IDismissProposalHandler }
