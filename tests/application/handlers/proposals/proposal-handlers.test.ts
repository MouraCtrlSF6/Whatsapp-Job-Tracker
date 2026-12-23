import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ReplyKind } from '../../../../src/application/enums/reply-kind.js'
import { ConfirmProposalHandler } from '../../../../src/application/handlers/confirm-proposal/confirm-proposal-handler.js'
import { ProposalState } from '../../../../src/domain/change-proposals/proposal-values.js'
import { JobRegion } from '../../../../src/domain/job-applications/opportunity-values.js'
import { ApplicationStatus } from '../../../../src/domain/job-applications/application-status.js'
import {
  TEST_CONVERSATION,
  createProposalHandlers,
} from '../../../support/fakes.js'
import {
  SequenceCodes,
  job,
  MemoryJobs,
  MemoryState,
  record,
  WriteFailure,
} from '../../../support/fakes.js'
describe('propostas de alteração', () => {
  let jobs: MemoryJobs

  let state: MemoryState

  let codes: SequenceCodes

  let proposalHandlers: ReturnType<typeof createProposalHandlers>

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1800000000000 })
    jobs = new MemoryJobs()
    state = new MemoryState()
    codes = new SequenceCodes()
    proposalHandlers = createProposalHandlers(jobs, state, codes)
  })

  afterEach(() => vi.useRealTimers())

  it('não grava ao preparar e exige confirmação correta antes de verificar o resultado', async () => {
    const result = await proposalHandlers.prepareCreate.handle({
      conversationId: TEST_CONVERSATION,
      job: job,
    })

    expect(result.kind).toBe(ReplyKind.Proposal)
    expect(jobs.writes).toBe(0)
    expect(
      await proposalHandlers.confirm.handle({
        conversationId: TEST_CONVERSATION,
        code: 'FFFFFF',
      }),
    ).toMatchObject({
      kind: ReplyKind.Notice,
    })
    expect(
      await proposalHandlers.confirm.handle({
        conversationId: TEST_CONVERSATION,
        code: (await state.getPending(TEST_CONVERSATION))!.code!,
      }),
    ).toMatchObject({
      kind: ReplyKind.Committed,
      job,
    })
    expect(jobs.writes).toBe(1)
    expect(await state.getPending(TEST_CONVERSATION)).toBeUndefined()
  })

  it('persiste Applying antes da primeira escrita externa', async () => {
    await proposalHandlers.prepareCreate.handle({
      conversationId: TEST_CONVERSATION,
      job: job,
    })

    const savedStates: ProposalState[] = []

    const saveOriginal = state.save.bind(state)
    const save = vi
      .spyOn(state, 'save')
      .mockImplementation(async (proposal, version) => {
        savedStates.push(proposal.state)
        await saveOriginal(proposal, version)
      })

    const applicationRepository = jobs.applicationRepository

    const applicationSave = vi.spyOn(applicationRepository, 'save')

    const confirm = new ConfirmProposalHandler(
      applicationRepository,
      state,
      'Painel',
      proposalHandlers.reconcile,
    )

    await confirm.handle({
      conversationId: TEST_CONVERSATION,
      code: (await state.getPending(TEST_CONVERSATION))!.code!,
    })

    expect(savedStates).toContain(ProposalState.Applying)
    expect(save).toHaveBeenCalled()
    expect(applicationSave).toHaveBeenCalled()
    expect(save.mock.invocationCallOrder[0]).toBeLessThan(
      applicationSave.mock.invocationCallOrder[0]!,
    )
  })

  it('expira em 15 minutos e permite substituir uma proposta por uma correção', async () => {
    await proposalHandlers.prepareCreate.handle({
      conversationId: TEST_CONVERSATION,
      job: job,
    })

    const old = (await state.getPending(TEST_CONVERSATION))!
    const oldCode = old.code!

    vi.setSystemTime(Date.now() + 60000)

    await proposalHandlers.prepareCreate.handle({
      conversationId: TEST_CONVERSATION,
      job: {
        ...job,
        title: 'Outro título',
      },
    })
    const corrected = (await state.getPending(TEST_CONVERSATION))!

    expect(corrected.id).toBe(old.id)
    expect(corrected.change!.after.id).toBe(old.change!.after.id)
    expect(corrected.change!.after.opportunity.title).toBe('Outro título')
    expect(corrected.expiresAt).toBe(old.expiresAt + 60000)
    await proposalHandlers.confirm.handle({
      conversationId: TEST_CONVERSATION,
      code: oldCode,
    })
    expect(jobs.writes).toBe(0)
    vi.setSystemTime(corrected.expiresAt)
    expect(
      await proposalHandlers.confirm.handle({
        conversationId: TEST_CONVERSATION,
        code: corrected.code!,
      }),
    ).toMatchObject({
      kind: ReplyKind.Notice,
      text: expect.stringMatching(/expirou|expirado/),
    })
    expect(jobs.writes).toBe(0)
  })

  it('só escreve uma vez em confirmações concorrentes do mesmo código', async () => {
    await proposalHandlers.prepareCreate.handle({
      conversationId: TEST_CONVERSATION,
      job,
    })

    const { code } = (await state.getPending())!
    const repository = jobs.applicationRepository
    const save = vi.spyOn(repository, 'save')
    const confirm = new ConfirmProposalHandler(
      repository,
      state,
      'Painel',
      proposalHandlers.reconcile,
    )

    const input = { conversationId: TEST_CONVERSATION, code: code! }
    const results = await Promise.allSettled([
      confirm.handle(input),
      confirm.handle(input),
    ])

    expect(save).toHaveBeenCalledTimes(1)
    expect(
      results.filter(
        (result) =>
          result.status === 'fulfilled' &&
          result.value.kind === ReplyKind.Committed,
      ),
    ).toHaveLength(1)
    expect(jobs.writes).toBe(1)
  })

  it('confirma somente pelo código ativo da conversa e não cancela uma escolha ambígua', async () => {
    await proposalHandlers.prepareCreate.handle({
      conversationId: TEST_CONVERSATION,
      job,
    })
    await proposalHandlers.prepareCreate.handle({
      conversationId: TEST_CONVERSATION,
      job: { ...job, id: 'outro', link: 'https://example.org/jobs/outro' },
    })

    const active = await proposalHandlers.getPending.handle(TEST_CONVERSATION)
    const matching = active.find(({ next }) => next.id === job.id)!

    expect(active).toHaveLength(2)
    expect(
      await proposalHandlers.cancel.handle(TEST_CONVERSATION),
    ).toMatchObject({
      text: expect.stringContaining('mais de uma'),
    })
    expect(
      await proposalHandlers.confirm.handle({
        conversationId: 'another-jid',
        code: matching.code,
      }),
    ).toMatchObject({ kind: ReplyKind.Notice })
    expect(jobs.writes).toBe(0)

    expect(
      await proposalHandlers.confirm.handle({
        conversationId: TEST_CONVERSATION,
        code: matching.code,
      }),
    ).toMatchObject({ kind: ReplyKind.Committed })
    expect(
      await proposalHandlers.getPending.handle(TEST_CONVERSATION),
    ).toHaveLength(1)
  })

  it('acumula correções da mesma edição e mantém somente o código mais recente', async () => {
    const current = record(job)
    jobs.snapshot.records = [current]

    const first = await proposalHandlers.prepareEdit.handle({
      conversationId: TEST_CONVERSATION,
      ref: current.ref,
      job: { ...job, status: ApplicationStatus.Applied },
    })

    expect(first.kind).toBe(ReplyKind.Proposal)
    const previous = (await state.getPending())!

    const second = await proposalHandlers.prepareEdit.handle({
      conversationId: TEST_CONVERSATION,
      ref: current.ref,
      job: { ...job, region: JobRegion.Emea },
    })

    expect(second).toMatchObject({
      proposal: {
        id: previous.id,
        before: current,
        next: { region: JobRegion.Emea, status: ApplicationStatus.Applied },
      },
    })
    expect(
      await proposalHandlers.confirm.handle({
        conversationId: TEST_CONVERSATION,
        code: previous.code!,
      }),
    ).toMatchObject({ kind: ReplyKind.Notice })

    const saved = (await state.getPending())!

    expect(saved.code).not.toBe(previous.code)
    expect(
      await proposalHandlers.confirm.handle({
        conversationId: TEST_CONVERSATION,
        code: saved.code!,
      }),
    ).toMatchObject({
      kind: ReplyKind.Committed,
      job: { region: JobRegion.Emea, status: ApplicationStatus.Applied },
    })
  })

  it('oculta propostas quando o prazo de cada estado termina', async () => {
    await proposalHandlers.prepareCreate.handle({
      conversationId: TEST_CONVERSATION,
      job,
    })

    const pending = (await state.getPending())!
    const preparedExpiry = pending.expiresAt

    expect(
      await proposalHandlers.getPending.handle(TEST_CONVERSATION),
    ).toHaveLength(1)

    vi.setSystemTime(preparedExpiry - 1)
    pending.begin(pending.code!)
    await state.replacePending(pending)

    vi.setSystemTime(preparedExpiry)
    expect(
      await proposalHandlers.getPending.handle(TEST_CONVERSATION),
    ).toHaveLength(1)

    vi.setSystemTime(pending.expiresAt)
    expect(
      await proposalHandlers.getPending.handle(TEST_CONVERSATION),
    ).toHaveLength(0)
  })

  it('recusa dados inválidos, duplicidade e seleção ambígua', async () => {
    await expect(
      proposalHandlers.prepareCreate.handle({
        conversationId: TEST_CONVERSATION,
        job: {
          ...job,
          region: 'Marte',
        },
      }),
    ).rejects.toThrow('region')
    jobs.snapshot.records = [record(job), record(job)]
    await expect(
      proposalHandlers.prepareCreate.handle({
        conversationId: TEST_CONVERSATION,
        job: job,
      }),
    ).rejects.toThrow('cadastrada')
    await expect(
      proposalHandlers.prepareEdit.handle({
        conversationId: TEST_CONVERSATION,
        ref: record(job).ref,
        job: {
          ...job,
          status: ApplicationStatus.Applied,
        },
      }),
    ).rejects.toThrow('ambígua')
  })

  it('relocaliza registros após ordenação e recusa mudanças manuais após a proposta', async () => {
    const other = record({
      ...job,
      id: 'outro',
      link: 'https://example.org/jobs/outro',
    })

    jobs.snapshot.records = [record(job)]
    await proposalHandlers.prepareEdit.handle({
      conversationId: TEST_CONVERSATION,
      ref: record(job).ref,
      job: {
        ...job,
        status: ApplicationStatus.Applied,
      },
    })
    jobs.snapshot.records = [other, record(job)]
    expect(
      await proposalHandlers.confirm.handle({
        conversationId: TEST_CONVERSATION,
        code: (await state.getPending(TEST_CONVERSATION))!.code!,
      }),
    ).toMatchObject({
      kind: ReplyKind.Committed,
    })
    expect(jobs.snapshot.records[1]!.applicationId).toBe(
      record(job).applicationId,
    )
    await proposalHandlers.prepareEdit.handle({
      conversationId: TEST_CONVERSATION,
      ref: jobs.snapshot.records[1]!.ref,
      job: {
        ...job,
        status: ApplicationStatus.Rejected,
      },
    })
    jobs.snapshot.records = [
      other,
      record({
        ...job,
        status: ApplicationStatus.Offered,
      }),
    ]
    expect(
      await proposalHandlers.confirm.handle({
        conversationId: TEST_CONVERSATION,
        code: (await state.getPending(TEST_CONVERSATION))!.code!,
      }),
    ).toMatchObject({
      kind: ReplyKind.Notice,
      text: expect.stringContaining('mudou'),
    })
    expect(jobs.writes).toBe(1)
  })

  it('detecta duplicidade surgida antes de confirmar', async () => {
    await proposalHandlers.prepareCreate.handle({
      conversationId: TEST_CONVERSATION,
      job: job,
    })
    jobs.snapshot.records = [record(job)]
    expect(
      await proposalHandlers.confirm.handle({
        conversationId: TEST_CONVERSATION,
        code: (await state.getPending(TEST_CONVERSATION))!.code!,
      }),
    ).toMatchObject({
      kind: ReplyKind.Notice,
    })
    expect(jobs.writes).toBe(0)
  })

  it('reconcilia timeout após gravação e não repete operações incertas', async () => {
    jobs.failure = WriteFailure.After
    await proposalHandlers.prepareCreate.handle({
      conversationId: TEST_CONVERSATION,
      job: job,
    })
    expect(
      await proposalHandlers.confirm.handle({
        conversationId: TEST_CONVERSATION,
        code: (await state.getPending(TEST_CONVERSATION))!.code!,
      }),
    ).toMatchObject({
      kind: ReplyKind.Committed,
    })
    jobs.snapshot.records = []
    jobs.failure = WriteFailure.Before
    await proposalHandlers.prepareCreate.handle({
      conversationId: TEST_CONVERSATION,
      job: job,
    })

    const code = (await state.getPending(TEST_CONVERSATION))!.code

    expect(
      await proposalHandlers.confirm.handle({
        conversationId: TEST_CONVERSATION,
        code: code!,
      }),
    ).toMatchObject({
      kind: ReplyKind.Notice,
      text: expect.stringContaining('incerto'),
    })
    await proposalHandlers.confirm.handle({
      conversationId: TEST_CONVERSATION,
      code: code!,
    })
    expect(jobs.writes).toBe(2)
    await expect(
      proposalHandlers.prepareCreate.handle({
        conversationId: TEST_CONVERSATION,
        job: job,
      }),
    ).rejects.toThrow('incerto')

    expect(
      await proposalHandlers.prepareCreate.handle({
        conversationId: TEST_CONVERSATION,
        job: { ...job, id: 'outra', link: 'https://example.org/jobs/outra' },
      }),
    ).toMatchObject({ kind: ReplyKind.Proposal })

    const pending = (await state.getPending(TEST_CONVERSATION))!

    jobs.snapshot.records = [
      {
        ...record(job),
        applicationId: pending.change!.after.id,
      },
    ]
    expect(
      await proposalHandlers.reconcile.handle({
        conversationId: TEST_CONVERSATION,
      }),
    ).toMatchObject({
      kind: ReplyKind.Committed,
    })
  })

  it('recupera intenção de gravação salva antes de um reinício', async () => {
    await proposalHandlers.prepareCreate.handle({
      conversationId: TEST_CONVERSATION,
      job: job,
    })

    const pending = (await state.getPending(TEST_CONVERSATION))!

    pending.begin(pending.code!)
    await state.replacePending(pending)
    jobs.snapshot.records = [
      {
        ...record(job),
        applicationId: pending.change!.after.id,
      },
    ]
    expect(
      await proposalHandlers.reconcile.handle({
        conversationId: TEST_CONVERSATION,
      }),
    ).toMatchObject({
      kind: ReplyKind.Committed,
    })
    expect(jobs.writes).toBe(0)
  })

  it('reconcilia por código entre duas propostas Applying sem escrever novamente', async () => {
    await proposalHandlers.prepareCreate.handle({
      conversationId: TEST_CONVERSATION,
      job,
    })
    await proposalHandlers.prepareCreate.handle({
      conversationId: TEST_CONVERSATION,
      job: { ...job, id: 'outra', link: 'https://example.org/jobs/outra' },
    })

    const prepared = await state.findByConversation(TEST_CONVERSATION)

    for (const { proposal, version } of prepared) {
      proposal.begin(proposal.code!)
      await state.save(proposal, version)
    }

    const applying = await state.findByConversation(TEST_CONVERSATION)
    const selected = applying.find(
      ({ proposal }) =>
        proposal.change?.after.opportunity.externalId === job.id,
    )!
    const other = applying.find(
      ({ proposal }) => proposal.id !== selected.proposal.id,
    )!

    jobs.snapshot.records = [
      { ...record(job), applicationId: selected.proposal.change!.after.id },
    ]

    expect(
      await proposalHandlers.reconcile.handle({
        conversationId: TEST_CONVERSATION,
      }),
    ).toMatchObject({
      kind: ReplyKind.Notice,
      text: expect.stringContaining('Confirme com o código'),
    })

    expect(
      await proposalHandlers.confirm.handle({
        conversationId: TEST_CONVERSATION,
        code: selected.proposal.code!,
      }),
    ).toMatchObject({
      kind: ReplyKind.Committed,
      proposalId: selected.proposal.id,
    })

    expect(jobs.writes).toBe(0)
    expect(
      await state.findById(TEST_CONVERSATION, selected.proposal.id),
    ).toBeUndefined()

    const preserved = await state.findById(TEST_CONVERSATION, other.proposal.id)

    expect(preserved?.version).toBe(other.version)
    expect(preserved?.proposal.snapshot).toEqual(other.proposal.snapshot)
  })

  it('mantém a intenção incerta quando a leitura de reconciliação falha', async () => {
    await proposalHandlers.prepareCreate.handle({
      conversationId: TEST_CONVERSATION,
      job: job,
    })

    const pending = (await state.getPending(TEST_CONVERSATION))!

    pending.begin(pending.code!)
    await state.replacePending(pending)
    jobs.readFailure = true

    expect(
      await proposalHandlers.reconcile.handle({
        conversationId: TEST_CONVERSATION,
      }),
    ).toMatchObject({
      kind: ReplyKind.Notice,
      text: expect.stringContaining('incerto'),
    })
    expect((await state.getPending(TEST_CONVERSATION))?.state).toBe(
      ProposalState.Uncertain,
    )
    expect(jobs.writes).toBe(0)
  })

  it('cancela proposta sem gravar e exige código para descartar incerteza', async () => {
    await proposalHandlers.prepareCreate.handle({
      conversationId: TEST_CONVERSATION,
      job: job,
    })
    expect(
      await proposalHandlers.cancel.handle(TEST_CONVERSATION),
    ).toMatchObject({
      kind: ReplyKind.Notice,
      text: expect.stringContaining('cancelada'),
    })
    expect(await state.getPending(TEST_CONVERSATION)).toBeUndefined()
    await proposalHandlers.prepareCreate.handle({
      conversationId: TEST_CONVERSATION,
      job: job,
    })
    jobs.failure = WriteFailure.Before

    const code = (await state.getPending(TEST_CONVERSATION))!.code

    await proposalHandlers.confirm.handle({
      conversationId: TEST_CONVERSATION,
      code: code!,
    })
    await proposalHandlers.cancel.handle(TEST_CONVERSATION)
    expect(await state.getPending(TEST_CONVERSATION)).toBeDefined()
    await proposalHandlers.dismiss.handle({
      conversationId: TEST_CONVERSATION,
      code: code!,
    })
    expect(await state.getPending(TEST_CONVERSATION)).toBeUndefined()
  })
})

describe('propostas sobre candidatura completa', () => {
  it('gera um único ID de candidatura e preserva a identidade em revisões conjuntas', async () => {
    const jobs = new MemoryJobs()

    const state = new MemoryState()

    const codes = new SequenceCodes()

    const handlers = createProposalHandlers(jobs, state, codes)

    await handlers.prepareCreate.handle({
      conversationId: TEST_CONVERSATION,
      job: job,
    })
    expect((await state.getPending(TEST_CONVERSATION))?.change?.after.id).toBe(
      'identity-1',
    )
    expect((await state.getPending(TEST_CONVERSATION))?.id).toBe('identity-2')
    await handlers.confirm.handle({
      conversationId: TEST_CONVERSATION,
      code: (await state.getPending(TEST_CONVERSATION))!.code!,
    })

    const current = jobs.snapshot.records[0]!

    const replacement = {
      ...job,
      title: 'Novo título',
      company: 'Outra empresa',
      link: 'https://other.org/jobs/42',
      status: ApplicationStatus.Applied,
    }

    await handlers.prepareEdit.handle({
      conversationId: TEST_CONVERSATION,
      ref: current.ref,
      job: replacement,
    })
    expect(
      (await state.getPending(TEST_CONVERSATION))?.change?.before?.id,
    ).toBe(current.applicationId)
    expect((await state.getPending(TEST_CONVERSATION))?.change?.after.id).toBe(
      current.applicationId,
    )
    expect(
      await handlers.confirm.handle({
        conversationId: TEST_CONVERSATION,
        code: (await state.getPending(TEST_CONVERSATION))!.code!,
      }),
    ).toMatchObject({
      kind: ReplyKind.Committed,
      job: replacement,
    })
    expect(jobs.snapshot.records[0]?.applicationId).toBe(current.applicationId)
    expect(jobs.writes).toBe(2)
  })
  it('mantém Uncertain quando parte do estado final diverge e confirma somente o snapshot inteiro', async () => {
    const jobs = new MemoryJobs()

    const state = new MemoryState()

    const handlers = createProposalHandlers(jobs, state, new SequenceCodes())

    await handlers.prepareCreate.handle({
      conversationId: TEST_CONVERSATION,
      job: job,
    })

    const proposal = (await state.getPending(TEST_CONVERSATION))!

    proposal.begin(proposal.code!)
    await state.replacePending(proposal)
    jobs.snapshot.records = [
      {
        ...record({
          ...job,
          title: 'Divergiu',
        }),
        applicationId: proposal.change!.after.id,
      },
    ]
    expect(
      await handlers.reconcile.handle({ conversationId: TEST_CONVERSATION }),
    ).toMatchObject({
      kind: ReplyKind.Notice,
    })
    expect((await state.getPending(TEST_CONVERSATION))?.state).toBe(
      ProposalState.Uncertain,
    )
    expect(jobs.writes).toBe(0)
    jobs.snapshot.records[0]!.job = { ...job }
    expect(
      await handlers.reconcile.handle({ conversationId: TEST_CONVERSATION }),
    ).toMatchObject({
      kind: ReplyKind.Committed,
    })
    expect(jobs.writes).toBe(0)
  })
})
