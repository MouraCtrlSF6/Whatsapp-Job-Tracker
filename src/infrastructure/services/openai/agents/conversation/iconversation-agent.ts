import type { BotReply } from '../../../../../application/dtos/bot-reply.js'
import type { ProposalDto } from '../../../../../application/dtos/proposal-dto.js'
import type { TurnDto } from '../../../../../application/dtos/turn-dto.js'

interface IConversationAgent {
  answer(request: {
    text: string
    conversationId: string
    history: TurnDto[]
    pending?: ProposalDto
  }): Promise<BotReply>
}

export type { IConversationAgent }
