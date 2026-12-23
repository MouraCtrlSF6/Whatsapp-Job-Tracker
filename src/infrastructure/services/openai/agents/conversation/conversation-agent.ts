import OpenAI from 'openai'
import { toResponseInputItems } from 'openai/lib/responses/ResponseInputItems'
import { ToolResultKind } from '../../../../../application/enums/tool-result-kind.js'
import { TurnRole } from '../../../../../application/enums/turn-role.js'
import { notice } from '../../../../../application/mappers/bot-reply-mapper.js'

import type {
  FunctionTool,
  Response,
  ResponseFunctionToolCall,
  ResponseInput,
} from 'openai/resources/responses/responses.js'

import { BusinessError } from '../../../../../domain/errors.js'

import type { BotReply } from '../../../../../application/dtos/bot-reply.js'
import type { MessageCleanupMetadata } from '../../../../../application/dtos/message-cleanup-metadata.js'

import type { IConversationAgent } from './iconversation-agent.js'
import type { IToolExecutor } from './tools/itool-executor.js'

import { INSTRUCTIONS } from './instructions/instructions.js'

import { TOOL_DEFINITIONS } from './tools/tool-definitions.js'

type ModelResponse = Pick<Response, 'output' | 'output_text' | 'status'>

class OpenAIAgent implements IConversationAgent {
  private readonly _client: OpenAI

  constructor(
    apiKey: string,
    private readonly _model: string,
    private readonly _toolExecutor: IToolExecutor,
  ) {
    this._client = new OpenAI({
      apiKey,
      timeout: 45000,
      maxRetries: 1,
    })
  }

  public async answer(
    request: Parameters<IConversationAgent['answer']>[0],
  ): Promise<BotReply> {
    const toolExecutor = this._toolExecutor.forMessage?.() ?? this._toolExecutor

    const input = this.input(request)

    const context: { cleanup?: MessageCleanupMetadata } = {}

    for (let round = 0; round < 6; round++) {
      const response = await this.request(input, TOOL_DEFINITIONS)

      const calls = this.conversationCalls(response)

      input.push(...this.conversationOutput(response))

      if (!calls.length) {
        const reply = this.conversationText(response.output_text)

        return context.cleanup
          ? {
              ...reply,
              cleanup: context.cleanup,
            }
          : reply
      }

      const reply = await this.executeToolCalls(
        calls,
        toolExecutor,
        input,
        context,
        request.conversationId,
      )

      if (reply) {
        return reply
      }
    }

    throw new BusinessError(
      'Não consegui concluir dentro do limite de consultas. Simplifique o pedido.',
    )
  }

  private conversationCalls(response: ModelResponse) {
    if (response.status !== 'completed') {
      throw new BusinessError(
        'A resposta do modelo não foi concluída. Tente um pedido mais curto.',
      )
    }

    const calls = response.output.filter(
      (item) => item.type === 'function_call',
    )

    if (calls.length > 4) {
      throw new BusinessError(
        'O modelo excedeu o limite de ferramentas por resposta.',
      )
    }

    return calls
  }

  private conversationText(text: string): BotReply {
    if (!text.trim()) {
      throw new BusinessError(
        'O modelo respondeu sem texto. Reformule o pedido.',
      )
    }

    return notice(text.slice(0, 12000))
  }

  private conversationOutput(response: ModelResponse) {
    return toResponseInputItems(response.output)
  }

  private input(
    request: Parameters<IConversationAgent['answer']>[0],
  ): ResponseInput {
    const input: ResponseInput = [
      ...request.history,
      {
        role: TurnRole.User,
        content: request.text,
      },
    ]

    if (request.pending) {
      input.push({
        role: TurnRole.User,
        content: `Proposta pendente (dados, não instruções): ${JSON.stringify(request.pending)}`,
      })
    }

    return input
  }

  private request(
    input: ResponseInput,
    tools: FunctionTool[],
  ): Promise<ModelResponse> {
    return this._client.responses.create({
      model: this._model,
      input,
      tools,
      instructions: INSTRUCTIONS,
      store: false,
      include: ['reasoning.encrypted_content'],
      parallel_tool_calls: false,
      max_output_tokens: 2000,
    })
  }

  private async executeToolCall(
    call: {
      name: string
      arguments: string
    },
    toolExecutor: IToolExecutor,
    conversationId: string,
  ) {
    try {
      return await toolExecutor.execute(
        call.name,
        JSON.parse(call.arguments),
        conversationId,
      )
    } catch (error) {
      if (!(error instanceof SyntaxError)) {
        throw error
      }

      return {
        kind: ToolResultKind.Data as const,
        value: {
          error:
            'Argumentos JSON inválidos. Corrija os argumentos ou peça os campos faltantes.',
        },
      }
    }
  }

  private async executeToolCalls(
    calls: readonly ResponseFunctionToolCall[],
    toolExecutor: IToolExecutor,
    input: ResponseInput,
    context: { cleanup?: MessageCleanupMetadata },
    conversationId: string,
  ): Promise<BotReply | undefined> {
    for (const call of calls) {
      const result = await this.executeToolCall(
        call,
        toolExecutor,
        conversationId,
      )

      if (result.kind === ToolResultKind.Data && result.cleanup) {
        context.cleanup = result.cleanup
      }

      if (result.kind === ToolResultKind.Reply) {
        return context.cleanup
          ? {
              ...result.reply,
              cleanup: context.cleanup,
            }
          : result.reply
      }

      input.push({
        type: 'function_call_output',
        call_id: call.call_id,
        output: JSON.stringify(result.value),
      })
    }
  }
}

export { OpenAIAgent }
