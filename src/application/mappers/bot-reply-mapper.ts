import { ReplyKind } from '../enums/reply-kind.js'
import type { BotReply } from '../dtos/bot-reply.js'

function notice(text: string): BotReply {
  return {
    kind: ReplyKind.Notice,
    text,
  }
}

export { notice }
