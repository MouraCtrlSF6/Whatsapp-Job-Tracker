import type { BotReply } from '../../../application/dtos/bot-reply.js'
import type { TurnDto } from '../../../application/dtos/turn-dto.js'
import type { ProposalDto } from '../../../application/dtos/proposal-dto.js'
import type { ToolExecutor } from '../../../application/ports.js'

interface ConversationAgent {
  answer(
    request: {
      text: string
      history: TurnDto[]
      pending?: ProposalDto
    },
    tools: ToolExecutor,
  ): Promise<BotReply>
}

export type { ConversationAgent }
