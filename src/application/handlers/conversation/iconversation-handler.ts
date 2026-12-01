import type { BotReply } from '../../dtos/bot-reply.js'
import { IHandler } from '../ihandler.js'

abstract class IConversationHandler implements IHandler<string, BotReply> {
  abstract handle(text: string): Promise<BotReply>
}

export { IConversationHandler }
