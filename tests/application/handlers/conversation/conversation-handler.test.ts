import { setup } from '../../../support/conversation-fixture.js'
import { describe, expect, it } from 'vitest'
import { ReplyKind } from '../../../../src/application/enums/reply-kind.js'
import { TurnRole } from '../../../../src/application/enums/turn-role.js'
import { ApplicationStatus } from '../../../../src/domain/job-applications/application-status.js'
import { TEST_CONVERSATION, job, record } from '../../../support/fakes.js'
import { MessageCleanupAction } from '../../../../src/application/enums/message-cleanup-action.js'

describe('conversa e ferramentas', () => {
  it('seleciona pelo ID interno quando não existe ID externo correspondente', async () => {
    const { conversation, jobs, agent } = setup()

    const current = {
      ...record({ ...job, id: '' }),
      applicationId: 'internal-id',
    }

    jobs.snapshot.records = [current]

    expect(
      await conversation.handle({
        text: 'verificar internal-id',
        conversationId: TEST_CONVERSATION,
      }),
    ).toMatchObject({
      kind: ReplyKind.Jobs,
      jobs: [current],
    })
    expect(
      await conversation.handle({
        text: 'aplicar internal-id',
        conversationId: TEST_CONVERSATION,
      }),
    ).toMatchObject({
      kind: ReplyKind.Proposal,
      cleanup: { action: MessageCleanupAction.Start },
    })
    expect(agent.answer).not.toHaveBeenCalled()
  })

  it('prioriza o ID externo quando outro registro possui o mesmo ID interno', async () => {
    const { conversation, jobs } = setup()

    jobs.snapshot.records = [
      record(job),
      {
        ...record({ ...job, id: 'other', company: 'Outra' }),
        applicationId: job.id,
      },
    ]

    expect(
      await conversation.handle({
        text: `verificar ${job.id}`,
        conversationId: TEST_CONVERSATION,
      }),
    ).toMatchObject({
      jobs: [record(job)],
    })
  })

  it('mantém vínculo de edição após código inválido e encerra após cancelamento', async () => {
    const { conversation, jobs, prepare, resolve, state } = setup()

    jobs.snapshot.records = [record(job)]
    resolve.cancel.mockRestore()

    await prepare.prepareEdit.handle({
      conversationId: TEST_CONVERSATION,
      ref: record(job).ref,
      job: { ...job, title: 'Título editado' },
    })

    expect(
      await conversation.handle({
        text: 'confirmar errado',
        conversationId: TEST_CONVERSATION,
      }),
    ).toMatchObject({
      cleanup: {
        action: MessageCleanupAction.Continue,
        proposalId: (await state.getPending(TEST_CONVERSATION))!.id,
      },
    })
    expect(
      await conversation.handle({
        text: 'cancelar',
        conversationId: TEST_CONVERSATION,
      }),
    ).toMatchObject({
      cleanup: { action: MessageCleanupAction.End },
    })
  })

  it.each([
    ['contar', 46],
    ['  CONTAR   pEnDeNtE  ', 45],
    ['contar   NÃO SE APLICA  ', 1],
    ['contar aplicado', 0],
  ])(
    'retorna apenas a contagem com %s sem chamar o agente',
    async (command, total) => {
      const { conversation, agent, jobs } = setup()

      jobs.snapshot.records = Array.from({ length: 45 }, (_, index) =>
        record({
          ...job,
          id: String(index),
        }),
      )
      jobs.snapshot.records.push(
        record({
          ...job,
          status: ApplicationStatus.NotApplicable,
        }),
      )
      expect(
        await conversation.handle({
          text: command,
          conversationId: TEST_CONVERSATION,
        }),
      ).toEqual({
        kind: ReplyKind.Notice,
        text: `Vagas encontradas: ${total}`,
      })
      expect(agent.answer).not.toHaveBeenCalled()
      expect(jobs.writes).toBe(0)
    },
  )

  it('encaminha status inválido ao agente e propaga falhas da planilha', async () => {
    const { conversation, agent, jobs } = setup()

    expect(
      await conversation.handle({
        text: 'contar inexistente',
        conversationId: TEST_CONVERSATION,
      }),
    ).toMatchObject({
      text: expect.stringContaining('Status inválido'),
    })
    expect(agent.answer).toHaveBeenCalledOnce()
    agent.answer.mockClear()
    jobs.readFailure = true
    await expect(
      conversation.handle({
        text: 'contar',
        conversationId: TEST_CONVERSATION,
      }),
    ).rejects.toThrow('Offline')
    expect(agent.answer).not.toHaveBeenCalled()
  })

  it.each(['help', 'ajuda', '  AJUDA  '])(
    'exibe sintaxe e descrição com %s sem agente ou planilha',
    async (command) => {
      const { conversation, agent, jobs } = setup()

      jobs.readFailure = true

      const result = await conversation.handle({
        text: command,
        conversationId: TEST_CONVERSATION,
      })

      expect(result).toMatchObject({
        kind: ReplyKind.Notice,
        text: expect.stringContaining('!tracker *verificar* ID'),
      })
      expect(result).toMatchObject({
        text: expect.stringContaining('!tracker *listar* [STATUS]'),
      })
      expect(result).toMatchObject({
        text: expect.stringContaining('!tracker *aplicar* ID'),
      })
      expect(result).toMatchObject({
        text: expect.stringContaining('!tracker *aprovar* ID'),
      })
      expect(result).toMatchObject({
        text: expect.stringContaining('!tracker *rejeitar* ID'),
      })
      expect(result).toMatchObject({
        text: expect.stringContaining('!tracker *reconciliar*'),
      })
      expect(agent.answer).not.toHaveBeenCalled()
    },
  )

  it('busca ID textual exato sem agente, mantendo zeros à esquerda', async () => {
    const { conversation, agent, jobs } = setup()

    jobs.snapshot.records = [
      record(job),
      record({
        ...job,
        id: '000420',
      }),
    ]
    expect(
      await conversation.handle({
        text: '  VERIFICAR  00042  ',
        conversationId: TEST_CONVERSATION,
      }),
    ).toEqual({
      kind: ReplyKind.Jobs,
      jobs: [record(job)],
      single: true,
    })
    expect(
      await conversation.handle({
        text: 'verificar 42',
        conversationId: TEST_CONVERSATION,
      }),
    ).toMatchObject({
      text: expect.stringContaining('Nenhuma vaga'),
    })
    expect(agent.answer).toHaveBeenCalledOnce()
  })

  it('lista todos os registros, inclusive além do limite do agente, e filtra status sem diferenciar caixa', async () => {
    const { conversation, agent, jobs } = setup()

    jobs.snapshot.records = Array.from({ length: 45 }, (_, index) =>
      record({
        ...job,
        id: String(index),
      }),
    )
    jobs.snapshot.records.push(
      record({
        ...job,
        id: 'outro',
        status: ApplicationStatus.NotApplicable,
      }),
    )

    const all = await conversation.handle({
      text: 'listar',
      conversationId: TEST_CONVERSATION,
    })

    expect(all).toMatchObject({
      kind: ReplyKind.Jobs,
      single: false,
    })

    if (all.kind !== ReplyKind.Jobs) {
      throw new Error('Esperava listagem')
    }

    expect(all.jobs).toHaveLength(46)
    expect(
      await conversation.handle({
        text: 'listar   nÃo Se ApLiCa   ',
        conversationId: TEST_CONVERSATION,
      }),
    ).toMatchObject({ jobs: [{ job: { id: 'outro' } }] })
    expect(
      await conversation.handle({
        text: 'listar aplicado',
        conversationId: TEST_CONVERSATION,
      }),
    ).toMatchObject({
      jobs: [],
    })
    expect(
      await conversation.handle({
        text: 'listar status inexistente',
        conversationId: TEST_CONVERSATION,
      }),
    ).toMatchObject({
      text: expect.stringContaining('Status inválido'),
    })
    expect(agent.answer).toHaveBeenCalledOnce()
  })

  it.each([
    ['aplicar', ApplicationStatus.Applied],
    ['aprovar', ApplicationStatus.Offered],
    ['rejeitar', ApplicationStatus.Rejected],
  ])(
    '%s prepara apenas o status e exige confirmação sem chamar o agente',
    async (command, status) => {
      const { conversation, agent, jobs, state } = setup()

      jobs.snapshot.records = [record(job)]
      expect(
        await conversation.handle({
          text: `${command.toUpperCase()} ${job.id}`,
          conversationId: TEST_CONVERSATION,
        }),
      ).toMatchObject({
        kind: ReplyKind.Proposal,
        proposal: {
          next: {
            ...job,
            status,
          },
          before: { job },
          code: expect.any(String),
        },
      })
      expect(
        (await state.getPending(TEST_CONVERSATION))?.change?.after.status,
      ).toBe(status)
      expect(jobs.writes).toBe(0)
      expect(agent.answer).not.toHaveBeenCalled()
    },
  )

  it.each(['verificar', 'aplicar', 'aprovar', 'rejeitar'])(
    'encaminha ID ausente em %s ao agente',
    async (command) => {
      const { conversation, agent } = setup()

      expect(
        await conversation.handle({
          text: command,
          conversationId: TEST_CONVERSATION,
        }),
      ).toMatchObject({
        text: expect.stringContaining('Informe o ID'),
      })
      expect(agent.answer).toHaveBeenCalledOnce()
    },
  )

  it('encaminha IDs ambíguos sem preparar mudanças e propaga falhas de leitura', async () => {
    const { conversation, jobs, state, agent } = setup()

    jobs.snapshot.records = [
      record(job),
      record({
        ...job,
        company: 'Outra',
      }),
    ]
    expect(
      await conversation.handle({
        text: `aplicar ${job.id}`,
        conversationId: TEST_CONVERSATION,
      }),
    ).toMatchObject({
      text: expect.stringContaining('Mais de uma vaga'),
    })
    expect(agent.answer).toHaveBeenCalledOnce()
    agent.answer.mockClear()
    expect(await state.getPending(TEST_CONVERSATION)).toBeUndefined()
    jobs.readFailure = true
    await expect(
      conversation.handle({
        text: 'listar',
        conversationId: TEST_CONVERSATION,
      }),
    ).rejects.toThrow('Offline')
    expect(agent.answer).not.toHaveBeenCalled()
    expect(jobs.writes).toBe(0)
  })

  it('processa confirmação e cancelamento sem delegar ao modelo', async () => {
    const { conversation, agent, confirm, resolve, reconcile } = setup()

    await conversation.handle({
      text: 'confirmar abcdef',
      conversationId: TEST_CONVERSATION,
    })
    await conversation.handle({
      text: 'cancelar',
      conversationId: TEST_CONVERSATION,
    })
    await conversation.handle({
      text: 'reconciliar',
      conversationId: TEST_CONVERSATION,
    })
    expect(confirm.execute).toHaveBeenCalledWith({
      conversationId: TEST_CONVERSATION,
      code: 'ABCDEF',
    })
    expect(resolve.cancel).toHaveBeenCalled()
    expect(reconcile.execute).toHaveBeenCalled()
    expect(agent.answer).not.toHaveBeenCalled()
  })

  it('envia histórico e proposta vigente para corrigir dados', async () => {
    const { state, prepare, agent, conversation } = setup()

    await prepare.prepareCreate.handle({
      conversationId: TEST_CONVERSATION,
      job: job,
    })
    state.remember('Cadastre', 'Proposta')
    await conversation.handle({
      text: 'Corrija o título',
      conversationId: TEST_CONVERSATION,
    })
    expect(agent.answer).toHaveBeenCalledWith(
      expect.objectContaining({
        text: 'Corrija o título',
        pending: expect.objectContaining({ next: job }),
        history: expect.arrayContaining([
          {
            role: TurnRole.User,
            content: 'Cadastre',
          },
        ]),
      }),
    )
  })

  it('não prossegue com ferramentas enquanto houver resultado incerto', async () => {
    const { prepare, state, conversation, agent, reconcile } = setup()

    await prepare.prepareCreate.handle({
      conversationId: TEST_CONVERSATION,
      job: job,
    })

    const pending = (await state.getPending(TEST_CONVERSATION))!

    pending.begin(pending.code!)
    await state.replacePending(pending)
    pending.markUncertain()
    await state.replacePending(pending)
    await conversation.handle({
      text: 'Cadastre outra vaga',
      conversationId: TEST_CONVERSATION,
    })
    expect(reconcile.execute).toHaveBeenCalled()
    expect(agent.answer).not.toHaveBeenCalled()
  })
})

describe('listagem sem ID externo', () => {
  it('transporta a identidade interna dos registros para a apresentação sem chamar o agente', async () => {
    const { conversation, agent, jobs } = setup()

    const current = {
      ...record({
        ...job,
        id: '',
      }),
      applicationId: '00123',
    }

    jobs.snapshot.records = [current]

    const reply = await conversation.handle({
      text: 'listar',
      conversationId: TEST_CONVERSATION,
    })

    expect(reply).toMatchObject({
      kind: ReplyKind.Jobs,
      jobs: [
        {
          applicationId: '00123',
          job: { id: '' },
        },
      ],
    })
    expect(jobs.writes).toBe(0)
    expect(agent.answer).not.toHaveBeenCalled()
  })
})
