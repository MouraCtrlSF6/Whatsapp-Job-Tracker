import { setup } from '../../../support/conversation-fixture.js'
import { describe, expect, it } from 'vitest'
import { ReplyKind } from '../../../../src/application/enums/reply-kind.js'
import { TurnRole } from '../../../../src/application/enums/turn-role.js'
import { ApplicationStatus } from '../../../../src/domain/job-applications/application-status.js'
import { job, record } from '../../../support/fakes.js'
import { MessageCleanupAction } from '../../../../src/application/enums/message-cleanup-action.js'

describe('conversa e ferramentas', () => {
  it('seleciona pelo ID interno quando não existe ID externo correspondente', async () => {
    const { conversation, jobs, agent } = setup()

    const current = {
      ...record({ ...job, id: '' }),
      applicationId: 'internal-id',
    }

    jobs.snapshot.records = [current]

    expect(await conversation.handle('verificar internal-id')).toMatchObject({
      kind: ReplyKind.Jobs,
      jobs: [current],
    })
    expect(await conversation.handle('aplicar internal-id')).toMatchObject({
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

    expect(await conversation.handle(`verificar ${job.id}`)).toMatchObject({
      jobs: [record(job)],
    })
  })

  it('mantém vínculo de edição após código inválido e encerra após cancelamento', async () => {
    const { conversation, jobs, prepare, resolve, state } = setup()

    jobs.snapshot.records = [record(job)]
    resolve.cancel.mockRestore()

    await prepare.prepareEdit.handle({
      ref: record(job).ref,
      job: { ...job, title: 'Título editado' },
    })

    expect(await conversation.handle('confirmar errado')).toMatchObject({
      cleanup: {
        action: MessageCleanupAction.Continue,
        proposalId: state.pending()!.id,
      },
    })
    expect(await conversation.handle('cancelar')).toMatchObject({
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
      expect(await conversation.handle(command)).toEqual({
        kind: ReplyKind.Notice,
        text: `Vagas encontradas: ${total}`,
      })
      expect(agent.answer).not.toHaveBeenCalled()
      expect(jobs.writes).toBe(0)
    },
  )

  it('encaminha status inválido ao agente e propaga falhas da planilha', async () => {
    const { conversation, agent, jobs } = setup()

    expect(await conversation.handle('contar inexistente')).toMatchObject({
      text: expect.stringContaining('Status inválido'),
    })
    expect(agent.answer).toHaveBeenCalledOnce()
    agent.answer.mockClear()
    jobs.readFailure = true
    await expect(conversation.handle('contar')).rejects.toThrow('Offline')
    expect(agent.answer).not.toHaveBeenCalled()
  })

  it.each(['help', 'ajuda', '  AJUDA  '])(
    'exibe sintaxe e descrição com %s sem agente ou planilha',
    async (command) => {
      const { conversation, agent, jobs } = setup()

      jobs.readFailure = true

      const result = await conversation.handle(command)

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
    expect(await conversation.handle('  VERIFICAR  00042  ')).toEqual({
      kind: ReplyKind.Jobs,
      jobs: [record(job)],
      single: true,
    })
    expect(await conversation.handle('verificar 42')).toMatchObject({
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

    const all = await conversation.handle('listar')

    expect(all).toMatchObject({
      kind: ReplyKind.Jobs,
      single: false,
    })

    if (all.kind !== ReplyKind.Jobs) {
      throw new Error('Esperava listagem')
    }

    expect(all.jobs).toHaveLength(46)
    expect(
      await conversation.handle('listar   nÃo Se ApLiCa   '),
    ).toMatchObject({ jobs: [{ job: { id: 'outro' } }] })
    expect(await conversation.handle('listar aplicado')).toMatchObject({
      jobs: [],
    })
    expect(
      await conversation.handle('listar status inexistente'),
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
        await conversation.handle(`${command.toUpperCase()} ${job.id}`),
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
      expect(state.pending()?.change.after.status).toBe(status)
      expect(jobs.writes).toBe(0)
      expect(agent.answer).not.toHaveBeenCalled()
    },
  )

  it.each(['verificar', 'aplicar', 'aprovar', 'rejeitar'])(
    'encaminha ID ausente em %s ao agente',
    async (command) => {
      const { conversation, agent } = setup()

      expect(await conversation.handle(command)).toMatchObject({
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
    expect(await conversation.handle(`aplicar ${job.id}`)).toMatchObject({
      text: expect.stringContaining('Mais de uma vaga'),
    })
    expect(agent.answer).toHaveBeenCalledOnce()
    agent.answer.mockClear()
    expect(state.pending()).toBeUndefined()
    jobs.readFailure = true
    await expect(conversation.handle('listar')).rejects.toThrow('Offline')
    expect(agent.answer).not.toHaveBeenCalled()
    expect(jobs.writes).toBe(0)
  })

  it('processa confirmação e cancelamento sem delegar ao modelo', async () => {
    const { conversation, agent, confirm, resolve, reconcile } = setup()

    await conversation.handle('confirmar abcdef')
    await conversation.handle('cancelar')
    await conversation.handle('reconciliar')
    expect(confirm.execute).toHaveBeenCalledWith('ABCDEF')
    expect(resolve.cancel).toHaveBeenCalled()
    expect(reconcile.execute).toHaveBeenCalled()
    expect(agent.answer).not.toHaveBeenCalled()
  })

  it('envia histórico e proposta vigente para corrigir dados', async () => {
    const { state, prepare, agent, conversation } = setup()

    await prepare.prepareCreate.handle(job)
    state.remember('Cadastre', 'Proposta')
    await conversation.handle('Corrija o título')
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

    await prepare.prepareCreate.handle(job)

    const pending = state.pending()!

    pending.begin(pending.code, pending.expiresAt - 1)
    pending.markUncertain()
    state.save(pending)
    await conversation.handle('Cadastre outra vaga')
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

    const reply = await conversation.handle('listar')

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
