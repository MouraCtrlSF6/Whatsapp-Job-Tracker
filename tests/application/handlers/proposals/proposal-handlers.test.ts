import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ReplyKind } from '../../../../src/application/enums/reply-kind.js'
import { ConfirmProposalHandler } from '../../../../src/application/handlers/confirm-proposal/confirm-proposal-handler.js'
import { ProposalState } from '../../../../src/domain/change-proposals/proposal-values.js'
import { ApplicationStatus } from '../../../../src/domain/job-applications/application-status.js'
import { createProposalHandlers } from '../../../support/fakes.js'
import {
  FakeTime,
  job,
  MemoryJobs,
  MemoryState,
  record,
  WriteFailure,
} from '../../../support/fakes.js'
describe('propostas de alteração', () => {
  let jobs: MemoryJobs

  let state: MemoryState

  let time: FakeTime

  let proposalHandlers: ReturnType<typeof createProposalHandlers>

  beforeEach(() => {
    jobs = new MemoryJobs()
    state = new MemoryState()
    time = new FakeTime()
    proposalHandlers = createProposalHandlers(
      jobs,
      state,
      time
    )
  })

  it('não grava ao preparar e exige confirmação correta antes de verificar o resultado', async () => {
    const result = await proposalHandlers.prepareCreate.handle(job)

    expect(result.kind).toBe(ReplyKind.Proposal)
    expect(jobs.writes).toBe(0)
    expect(await proposalHandlers.confirm.handle('FFFFFF')).toMatchObject({
      kind: ReplyKind.Notice,
    })
    expect(
      await proposalHandlers.confirm.handle(state.pending()!.code),
    ).toMatchObject({
      kind: ReplyKind.Committed,
      job,
    })
    expect(jobs.writes).toBe(1)
    expect(state.pending()).toBeUndefined()
  })

  it('persiste Applying antes da primeira escrita externa', async () => {
    await proposalHandlers.prepareCreate.handle(job)

    const savedStates: ProposalState[] = []

    const save = vi.spyOn(state, 'save').mockImplementation((proposal) => {
      savedStates.push(proposal.state)
      state.proposal = structuredClone(proposal.snapshot)
    })

    const applicationRepository = jobs.applicationRepository

    const applicationSave = vi.spyOn(applicationRepository, 'save')

    const confirm = new ConfirmProposalHandler(
      applicationRepository,
      state,
      time,
      'Painel',
      proposalHandlers.reconcile,
    )

    await confirm.handle(state.pending()!.code)

    expect(savedStates).toContain(ProposalState.Applying)
    expect(save).toHaveBeenCalled()
    expect(applicationSave).toHaveBeenCalled()
    expect(save.mock.invocationCallOrder[0]).toBeLessThan(
      applicationSave.mock.invocationCallOrder[0]!,
    )
  })

  it('expira em 15 minutos e permite substituir uma proposta por uma correção', async () => {
    await proposalHandlers.prepareCreate.handle(job)

    const oldCode = state.pending()!.code

    await proposalHandlers.prepareCreate.handle({
      ...job,
      title: 'Outro título',
    })
    expect(state.pending()!.change.after.opportunity.title).toBe('Outro título')
    await proposalHandlers.confirm.handle(oldCode)
    expect(jobs.writes).toBe(0)
    time.time += 15 * 60000
    expect(
      await proposalHandlers.confirm.handle(state.pending()!.code),
    ).toMatchObject({
      kind: ReplyKind.Notice,
      text: expect.stringContaining('expirou'),
    })
    expect(jobs.writes).toBe(0)
  })

  it('oculta proposta preparada expirada, mas mantém a intenção incerta visível', async () => {
    await proposalHandlers.prepareCreate.handle(job)

    const pending = state.pending()!

    expect(proposalHandlers.getPending.handle()).toBeDefined()

    time.time = pending.expiresAt

    expect(proposalHandlers.getPending.handle()).toBeUndefined()

    pending.begin(pending.code, pending.expiresAt - 1)
    pending.markUncertain()
    state.save(pending)

    expect(proposalHandlers.getPending.handle()).toBeDefined()
  })

  it('recusa dados inválidos, duplicidade e seleção ambígua', async () => {
    await expect(
      proposalHandlers.prepareCreate.handle({
        ...job,
        region: 'Marte',
      }),
    ).rejects.toThrow('region')
    jobs.snapshot.records = [record(job), record(job)]
    await expect(proposalHandlers.prepareCreate.handle(job)).rejects.toThrow(
      'cadastrada',
    )
    await expect(
      proposalHandlers.prepareEdit.handle({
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
      ref: record(job).ref,
      job: {
        ...job,
        status: ApplicationStatus.Applied,
      },
    })
    jobs.snapshot.records = [other, record(job)]
    expect(
      await proposalHandlers.confirm.handle(state.pending()!.code),
    ).toMatchObject({
      kind: ReplyKind.Committed,
    })
    expect(jobs.snapshot.records[1]!.applicationId).toBe(
      record(job).applicationId,
    )
    await proposalHandlers.prepareEdit.handle({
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
      await proposalHandlers.confirm.handle(state.pending()!.code),
    ).toMatchObject({
      kind: ReplyKind.Notice,
      text: expect.stringContaining('mudou'),
    })
    expect(jobs.writes).toBe(1)
  })

  it('detecta duplicidade surgida antes de confirmar', async () => {
    await proposalHandlers.prepareCreate.handle(job)
    jobs.snapshot.records = [record(job)]
    expect(
      await proposalHandlers.confirm.handle(state.pending()!.code),
    ).toMatchObject({
      kind: ReplyKind.Notice,
    })
    expect(jobs.writes).toBe(0)
  })

  it('reconcilia timeout após gravação e não repete operações incertas', async () => {
    jobs.failure = WriteFailure.After
    await proposalHandlers.prepareCreate.handle(job)
    expect(
      await proposalHandlers.confirm.handle(state.pending()!.code),
    ).toMatchObject({
      kind: ReplyKind.Committed,
    })
    jobs.snapshot.records = []
    jobs.failure = WriteFailure.Before
    await proposalHandlers.prepareCreate.handle(job)

    const code = state.pending()!.code

    expect(await proposalHandlers.confirm.handle(code)).toMatchObject({
      kind: ReplyKind.Notice,
      text: expect.stringContaining('incerto'),
    })
    await proposalHandlers.confirm.handle(code)
    expect(jobs.writes).toBe(2)
    await expect(proposalHandlers.prepareCreate.handle(job)).rejects.toThrow(
      'incerto',
    )

    const pending = state.pending()!

    jobs.snapshot.records = [
      {
        ...record(job),
        applicationId: pending.change.after.id,
      },
    ]
    expect(await proposalHandlers.reconcile.handle()).toMatchObject({
      kind: ReplyKind.Committed,
    })
  })

  it('recupera intenção de gravação salva antes de um reinício', async () => {
    await proposalHandlers.prepareCreate.handle(job)

    const pending = state.pending()!

    pending.begin(pending.code, pending.expiresAt - 1)
    state.save(pending)
    jobs.snapshot.records = [
      {
        ...record(job),
        applicationId: pending.change.after.id,
      },
    ]
    expect(await proposalHandlers.reconcile.handle()).toMatchObject({
      kind: ReplyKind.Committed,
    })
    expect(jobs.writes).toBe(0)
  })

  it('mantém a intenção incerta quando a leitura de reconciliação falha', async () => {
    await proposalHandlers.prepareCreate.handle(job)

    const pending = state.pending()!

    pending.begin(pending.code, pending.expiresAt - 1)
    state.save(pending)
    jobs.readFailure = true

    expect(await proposalHandlers.reconcile.handle()).toMatchObject({
      kind: ReplyKind.Notice,
      text: expect.stringContaining('incerto'),
    })
    expect(state.pending()?.state).toBe(ProposalState.Uncertain)
    expect(jobs.writes).toBe(0)
  })

  it('cancela proposta sem gravar e exige código para descartar incerteza', async () => {
    await proposalHandlers.prepareCreate.handle(job)
    expect(await proposalHandlers.cancel.handle()).toMatchObject({
      kind: ReplyKind.Notice,
      text: expect.stringContaining('cancelada'),
    })
    expect(state.pending()).toBeUndefined()
    await proposalHandlers.prepareCreate.handle(job)
    jobs.failure = WriteFailure.Before

    const code = state.pending()!.code

    await proposalHandlers.confirm.handle(code)
    await proposalHandlers.cancel.handle()
    expect(state.pending()).toBeDefined()
    proposalHandlers.dismiss.handle(code)
    expect(state.pending()).toBeUndefined()
  })
})

describe('propostas sobre candidatura completa', () => {
  it('gera um único ID de candidatura e preserva a identidade em revisões conjuntas', async () => {
    const jobs = new MemoryJobs()

    const state = new MemoryState()

    const time = new FakeTime()

    const handlers = createProposalHandlers(
      jobs,
      state,
      time
    )

    await handlers.prepareCreate.handle(job)
    expect(state.pending()?.change.after.id).toBe('identity-1')
    expect(state.pending()?.id).toBe('identity-2')
    await handlers.confirm.handle(state.pending()!.code)

    const current = jobs.snapshot.records[0]!

    const replacement = {
      ...job,
      title: 'Novo título',
      company: 'Outra empresa',
      link: 'https://other.org/jobs/42',
      status: ApplicationStatus.Applied,
    }

    await handlers.prepareEdit.handle({
      ref: current.ref,
      job: replacement,
    })
    expect(state.pending()?.change.before?.id).toBe(current.applicationId)
    expect(state.pending()?.change.after.id).toBe(current.applicationId)
    expect(await handlers.confirm.handle(state.pending()!.code)).toMatchObject({
      kind: ReplyKind.Committed,
      job: replacement,
    })
    expect(jobs.snapshot.records[0]?.applicationId).toBe(current.applicationId)
    expect(jobs.writes).toBe(2)
  })
  it('mantém Uncertain quando parte do estado final diverge e confirma somente o snapshot inteiro', async () => {
    const jobs = new MemoryJobs()

    const state = new MemoryState()

    const handlers = createProposalHandlers(
      jobs,
      state,
      new FakeTime()
    )

    await handlers.prepareCreate.handle(job)

    const proposal = state.pending()!

    proposal.begin(proposal.code, proposal.expiresAt - 1)
    state.save(proposal)
    jobs.snapshot.records = [
      {
        ...record({
          ...job,
          title: 'Divergiu',
        }),
        applicationId: proposal.change.after.id,
      },
    ]
    expect(await handlers.reconcile.handle()).toMatchObject({
      kind: ReplyKind.Notice,
    })
    expect(state.pending()?.state).toBe(ProposalState.Uncertain)
    expect(jobs.writes).toBe(0)
    jobs.snapshot.records[0]!.job = { ...job }
    expect(await handlers.reconcile.handle()).toMatchObject({
      kind: ReplyKind.Committed,
    })
    expect(jobs.writes).toBe(0)
  })
})
