import type { BotReply } from '../../dtos/bot-reply.js'

interface ReplyPresenter {
  present(reply: BotReply): string
}

export type { ReplyPresenter }
