import { toResponseInputItems } from 'openai/lib/responses/ResponseInputItems'
import type { Response } from 'openai/resources/responses/responses.js'
import type { BotReply } from '../../../../application/dtos/bot-reply.js'
import { notice } from '../../../../application/mappers/bot-reply-mapper.js'
import { BusinessError } from '../../../../domain/errors.js'

type ModelResponse = Pick<Response, 'output' | 'output_text' | 'status'>

function conversationCalls(response: ModelResponse) {
  if (response.status !== 'completed') {
    throw new BusinessError(
      'A resposta do modelo não foi concluída. Tente um pedido mais curto.',
    )
  }

  const calls = response.output.filter((item) => item.type === 'function_call')

  if (calls.length > 4) {
    throw new BusinessError(
      'O modelo excedeu o limite de ferramentas por resposta.',
    )
  }

  return calls
}

function conversationText(text: string): BotReply {
  if (!text.trim()) {
    throw new BusinessError('O modelo respondeu sem texto. Reformule o pedido.')
  }

  return notice(text.slice(0, 12000))
}

function conversationOutput(response: ModelResponse) {
  return toResponseInputItems(response.output)
}

export { conversationCalls, conversationText, conversationOutput }

export type { ModelResponse }
