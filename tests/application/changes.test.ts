import { ReplyKind, ProposalState } from '../../src/application/enums.js'
import { ApplicationStatus } from '../../src/domain/job.js'
import { beforeEach, describe, expect, it } from 'vitest'
import { PrepareChange } from '../../src/application/prepare-change.js'
import { ConfirmChange } from '../../src/application/confirm-change.js'
import { ReconcileChange } from '../../src/application/reconcile-change.js'
import { ResolvePending } from '../../src/application/resolve-pending.js'
import {
  job,
  record,
  FakeTime,
  MemoryJobs,
  MemoryState,
  WriteFailure,
} from '../support/fakes.js'
describe('propostas de alteração', () => {
  let jobs: MemoryJobs

  let state: MemoryState

  let time: FakeTime

  let prepare: PrepareChange

  let confirm: ConfirmChange

  let reconcile: ReconcileChange

  beforeEach(() => {
    jobs = new MemoryJobs()
    state = new MemoryState()
    time = new FakeTime()
    prepare = new PrepareChange({
      jobs,
      proposals: state,
      clock: time,
      codes: time,
    })
    reconcile = new ReconcileChange({
      jobs,
      proposals: state,
    })
    confirm = new ConfirmChange({
      jobs,
      proposals: state,
      clock: time,
      reconcile,
    })
  })

  it('não grava ao preparar e exige confirmação correta antes de verificar o resultado', async () => {
    const result = await prepare.create(job)

    expect(result.kind).toBe(ReplyKind.Proposal)
    expect(jobs.writes).toBe(0)
    expect(await confirm.execute('FFFFFF')).toMatchObject({
      kind: ReplyKind.Notice,
    })
    expect(await confirm.execute(state.pending()!.code)).toMatchObject({
      kind: ReplyKind.Committed,
      job,
    })
    expect(jobs.writes).toBe(1)
    expect(state.pending()).toBeUndefined()
  })

  it('expira em 15 minutos e permite substituir uma proposta por uma correção', async () => {
    await prepare.create(job)

    const oldCode = state.pending()!.code

    await prepare.create({
      ...job,
      title: 'Outro título',
    })
    expect(state.pending()!.next.title).toBe('Outro título')
    await confirm.execute(oldCode)
    expect(jobs.writes).toBe(0)
    time.time += 15 * 60000
    expect(await confirm.execute(state.pending()!.code)).toMatchObject({
      kind: ReplyKind.Notice,
      text: expect.stringContaining('expirou'),
    })
    expect(jobs.writes).toBe(0)
  })

  it('recusa dados inválidos, duplicidade e seleção ambígua', async () => {
    await expect(
      prepare.create({
        ...job,
        region: 'Marte',
      }),
    ).rejects.toThrow('region')
    jobs.snapshot.records = [record(job), record(job, 4)]
    await expect(prepare.create(job)).rejects.toThrow('cadastrada')
    await expect(
      prepare.edit({
        ref: record(job).ref,
        job: {
          ...job,
          status: ApplicationStatus.Applied,
        },
      }),
    ).rejects.toThrow('ambígua')
  })

  it('relocaliza registros após ordenação e recusa mudanças manuais após a proposta', async () => {
    jobs.snapshot.records = [record(job)]
    await prepare.edit({
      ref: record(job).ref,
      job: {
        ...job,
        status: ApplicationStatus.Applied,
      },
    })
    jobs.snapshot.records = [record(job, 21)]
    expect(await confirm.execute(state.pending()!.code)).toMatchObject({
      kind: ReplyKind.Committed,
    })
    expect(jobs.snapshot.records[0]!.row).toBe(21)
    await prepare.edit({
      ref: jobs.snapshot.records[0]!.ref,
      job: {
        ...job,
        status: ApplicationStatus.Rejected,
      },
    })
    jobs.snapshot.records = [
      record(
        {
          ...job,
          status: ApplicationStatus.Offered,
        },
        21,
      ),
    ]
    expect(await confirm.execute(state.pending()!.code)).toMatchObject({
      kind: ReplyKind.Notice,
      text: expect.stringContaining('mudou'),
    })
    expect(jobs.writes).toBe(1)
  })

  it('detecta duplicidade surgida antes de confirmar', async () => {
    await prepare.create(job)
    jobs.snapshot.records = [record(job)]
    expect(await confirm.execute(state.pending()!.code)).toMatchObject({
      kind: ReplyKind.Notice,
    })
    expect(jobs.writes).toBe(0)
  })

  it('reconcilia timeout após gravação e não repete operações incertas', async () => {
    jobs.failure = WriteFailure.After
    await prepare.create(job)
    expect(await confirm.execute(state.pending()!.code)).toMatchObject({
      kind: ReplyKind.Committed,
    })
    jobs.snapshot.records = []
    jobs.failure = WriteFailure.Before
    await prepare.create(job)

    const code = state.pending()!.code

    expect(await confirm.execute(code)).toMatchObject({
      kind: ReplyKind.Notice,
      text: expect.stringContaining('incerto'),
    })
    await confirm.execute(code)
    expect(jobs.writes).toBe(2)
    await expect(prepare.create(job)).rejects.toThrow('incerto')
    jobs.snapshot.records = [record(job)]
    expect(await reconcile.execute()).toMatchObject({
      kind: ReplyKind.Committed,
    })
  })

  it('recupera intenção de gravação salva antes de um reinício', async () => {
    await prepare.create(job)
    state.save({
      ...state.pending()!,
      state: ProposalState.Applying,
    })
    jobs.snapshot.records = [record(job)]
    expect(await reconcile.execute()).toMatchObject({
      kind: ReplyKind.Committed,
    })
    expect(jobs.writes).toBe(0)
  })

  it('cancela proposta sem gravar e exige código para descartar incerteza', async () => {
    const resolve = new ResolvePending({
      proposals: state,
      reconcile,
    })

    await prepare.create(job)
    expect(await resolve.cancel()).toMatchObject({
      kind: ReplyKind.Notice,
      text: expect.stringContaining('cancelada'),
    })
    expect(state.pending()).toBeUndefined()
    await prepare.create(job)
    jobs.failure = WriteFailure.Before

    const code = state.pending()!.code

    await confirm.execute(code)
    await resolve.cancel()
    expect(state.pending()).toBeDefined()
    resolve.dismiss(code)
    expect(state.pending()).toBeUndefined()
  })
})
