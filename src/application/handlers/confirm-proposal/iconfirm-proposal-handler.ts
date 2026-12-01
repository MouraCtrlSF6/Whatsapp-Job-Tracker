import type { IHandler } from '../ihandler.js'
import type { BotReply } from '../../dtos/bot-reply.js'

abstract class IConfirmProposalHandler implements IHandler<string, BotReply> {
  abstract handle(input: string): Promise<BotReply>
}

export { IConfirmProposalHandler }
