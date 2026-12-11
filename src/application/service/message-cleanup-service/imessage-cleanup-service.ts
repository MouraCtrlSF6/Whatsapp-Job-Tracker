import type { BotReply } from '../../dtos/bot-reply.js'
import type { SentMessageKey } from '../../dtos/sent-message-key.js'

abstract class IMessageCleanupService {
  abstract prepare(messageId: string, reply: BotReply): void

  abstract record(messageId: string, key: SentMessageKey): void

  abstract delivered(
    messageId: string,
    remove: (key: SentMessageKey) => Promise<void>,
  ): Promise<void>
}

export { IMessageCleanupService }
