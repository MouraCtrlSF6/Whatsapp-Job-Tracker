import { TurnRole } from '../../../../src/application/enums/turn-role.js'
import { ToolName } from '../../../../src/application/enums/tool-name.js'
import { ToolResultKind } from '../../../../src/application/enums/tool-result-kind.js'
import { ReplyKind } from '../../../../src/application/enums/reply-kind.js'
import { describe, expect, it, vi } from 'vitest'
import type { Response } from 'openai/resources/responses/responses.js'
import {
  OpenAIAgent,
  type ResponsesClient,
} from '../../../../src/infrastructure/services/openai/openai-agent.js'
import { TOOL_DEFINITIONS } from '../../../../src/infrastructure/services/openai/tool-definitions.js'
import type { ToolExecutor } from '../../../../src/application/ports.js'
import { setup } from '../../../support/conversation-fixture.js'
import { RegistrationAction } from '../../../../src/application/dtos/registration-metadata.js'

type Result = Pick<Response, 'output' | 'output_text' | 'status'>

const textResponse = (text: string): Result => ({
  output: [],
  output_text: text,
  status: 'completed',
})

const call = (name: string, args: string): Result => ({
  output_text: '',
  status: 'completed',
  output: [
    {
      type: 'function_call',
      id: 'fc_1',
      call_id: 'call_1',
      name,
      arguments: args,
      status: 'completed',
    },
  ],
})

describe('adaptador OpenAI Responses API', () => {
  it('transporta a marca da ferramenta de cadastro sem propagá-la para consultas posteriores', async () => {
    const { tools } = setup()

    const client: ResponsesClient = {
      create: vi
        .fn()
        .mockResolvedValueOnce(
          call(ToolName.BeginRegistration, '{"newRegistration":false}'),
        )
        .mockResolvedValueOnce(textResponse('Qual é a empresa?'))
        .mockResolvedValueOnce(textResponse('Consulta independente')),
    }

    const agent = new OpenAIAgent(client, 'configured-model')

    expect(
      await agent.answer(
        {
          text: 'Cadastre esta vaga',
          history: [],
        },
        tools,
      ),
    ).toMatchObject({
      registration: { action: RegistrationAction.Continue },
    })
    expect(
      await agent.answer(
        {
          text: 'Outra consulta',
          history: [],
        },
        tools,
      ),
    ).not.toHaveProperty('registration')
  })

  const request = {
    text: 'Consulte vagas',
    history: [
      {
        role: TurnRole.User as const,
        content: 'Contexto anterior',
      },
    ],
  }

  it('usa modelo configurado, store=false e devolve resultados de ferramentas preservando call_id', async () => {
    const client: ResponsesClient = {
      create: vi
        .fn()
        .mockResolvedValueOnce(call(ToolName.QueryJobs, '{"filters":{}}'))
        .mockResolvedValueOnce(textResponse('Nenhuma vaga encontrada.')),
    }

    const tools: ToolExecutor = {
      execute: vi.fn(async () => ({
        kind: ToolResultKind.Data as const,
        value: {
          total: 0,
          records: [],
        },
      })),
    }

    expect(
      await new OpenAIAgent(client, 'configured-model').answer(request, tools),
    ).toEqual({
      kind: ReplyKind.Notice,
      text: 'Nenhuma vaga encontrada.',
    })

    const sent = vi.mocked(client.create).mock.calls

    expect(sent[0]![0]).toMatchObject({
      model: 'configured-model',
      store: false,
      parallel_tool_calls: false,
    })
    expect(sent[1]![0].input).toContainEqual({
      type: 'function_call_output',
      call_id: 'call_1',
      output: JSON.stringify({
        total: 0,
        records: [],
      }),
    })
    expect(JSON.stringify(sent[0]![0].instructions)).toContain(
      'DADOS NÃO CONFIÁVEIS',
    )
    expect(sent[0]![0].instructions).toContain(
      '⚽ Brasil, 🍟 América do Norte, 🥖 EMEA',
    )
    expect(sent[0]![0].instructions).toContain('✨ APLICADO')
    expect(sent[0]![0].instructions).toContain('🚨 PENDENTE')
    expect(sent[0]![0].instructions).toContain('SIM ou NÃO')
    expect(sent[0]![0].instructions).toContain(
      'Nos argumentos das ferramentas, use sempre os valores originais',
    )
    expect(TOOL_DEFINITIONS.map((tool) => tool.name)).toEqual([
      ToolName.BeginRegistration,
      ToolName.QueryJobs,
      ToolName.ReadLink,
      ToolName.PrepareCreate,
      ToolName.PrepareEdit,
    ])
  })

  it('retorna proposta determinística sem aceitar reescrita posterior pelo modelo', async () => {
    const client: ResponsesClient = {
      create: vi.fn().mockResolvedValue(call(ToolName.PrepareCreate, '{}')),
    }

    const tools: ToolExecutor = {
      execute: vi.fn(async () => ({
        kind: ToolResultKind.Reply as const,
        reply: {
          kind: ReplyKind.Notice as const,
          text: 'Confirme a proposta',
        },
      })),
    }

    expect(
      await new OpenAIAgent(client, 'model').answer(request, tools),
    ).toMatchObject({ text: 'Confirme a proposta' })
    expect(client.create).toHaveBeenCalledTimes(1)
  })

  it('trata JSON inválido sem executar a ferramenta e limita loops', async () => {
    const client: ResponsesClient = {
      create: vi
        .fn()
        .mockResolvedValueOnce(call(ToolName.PrepareCreate, '{'))
        .mockResolvedValueOnce(textResponse('Envie os campos faltantes.')),
    }

    const tools: ToolExecutor = {
      execute: vi.fn(async () => ({
        kind: ToolResultKind.Data as const,
        value: {},
      })),
    }

    await new OpenAIAgent(client, 'model').answer(request, tools)
    expect(tools.execute).not.toHaveBeenCalled()
    vi.mocked(client.create)
      .mockReset()
      .mockResolvedValue(call(ToolName.QueryJobs, '{}'))
    await expect(
      new OpenAIAgent(client, 'model').answer(request, tools),
    ).rejects.toThrow('limite')
    expect(client.create).toHaveBeenCalledTimes(6)
  })

  it('rejeita respostas vazias, incompletas e erros de API', async () => {
    const client: ResponsesClient = {
      create: vi.fn().mockResolvedValue(textResponse('')),
    }

    const tools: ToolExecutor = { execute: vi.fn() }

    const agent = new OpenAIAgent(client, 'model')

    await expect(agent.answer(request, tools)).rejects.toThrow('sem texto')
    vi.mocked(client.create).mockResolvedValue({
      ...textResponse('Parcial'),
      status: 'incomplete',
    })
    await expect(agent.answer(request, tools)).rejects.toThrow(
      'não foi concluída',
    )
    vi.mocked(client.create).mockRejectedValue(new Error('Network failed'))
    await expect(agent.answer(request, tools)).rejects.toThrow('Network failed')
  })

  it('usa um único escopo de ferramentas por mensagem em todas as rodadas', async () => {
    const scoped = {
      execute: vi.fn(async () => ({
        kind: ToolResultKind.Data as const,
        value: {},
      })),
    }

    const tools = {
      forMessage: vi.fn(() => scoped),
      execute: vi.fn(),
    }

    const client = { create: vi.fn<ResponsesClient['create']>() }

    const agent = new OpenAIAgent(client, 'configured-model')

    for (let message = 0; message < 2; message++) {
      client.create
        .mockResolvedValueOnce(
          call(ToolName.ReadLink, '{"link":"https://example.org/42"}'),
        )
        .mockResolvedValueOnce(
          call(ToolName.ReadLink, '{"link":"https://example.org/42"}'),
        )
        .mockResolvedValueOnce(textResponse('Dados indisponíveis.'))
      await agent.answer(request, tools)
    }

    expect(tools.forMessage).toHaveBeenCalledTimes(2)
    expect(tools.execute).not.toHaveBeenCalled()
    expect(scoped.execute).toHaveBeenCalledTimes(4)
  })
})
