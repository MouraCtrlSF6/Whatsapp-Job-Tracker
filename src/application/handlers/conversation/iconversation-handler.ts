import type { IHandler } from '../ihandler.js'
import type { BotReply } from '../../dtos/bot-reply.js'

type ConversationInput = {
  readonly text: string
  readonly conversationId: string
}

abstract class IConversationHandler implements IHandler<
  ConversationInput,
  BotReply
> {
  public abstract handle(input: ConversationInput): Promise<BotReply>
}

export { IConversationHandler }

export type { ConversationInput }
