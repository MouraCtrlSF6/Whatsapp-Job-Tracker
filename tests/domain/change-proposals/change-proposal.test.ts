import { describe, expect, it } from 'vitest'
import { ChangeProposalFactory } from '../../../src/domain/change-proposals/factories/change-proposal-factory.js'
import {
  ProposalKind,
  ProposalState,
} from '../../../src/domain/change-proposals/proposal-values.js'
import { changeForJob, job } from '../../support/fakes.js'

function proposal() {
  return ChangeProposalFactory.create(
    {
      id: 'proposal',
      code: 'ABC123',
      kind: ProposalKind.Create,
      scope: 'Painel',
      change: changeForJob(job, 'app'),
    },
    1000,
  )
}

describe('ChangeProposal e sua factory', () => {
  it('define validade de 15 minutos e exige código vigente antes de aplicar', () => {
    const change = proposal()

    expect(change.expiresAt).toBe(901000)
    expect(() => change.begin('FFFFFF', 1000)).toThrow()
    expect(change.state).toBe(ProposalState.Prepared)

    change.begin('abc123', 1000)

    expect(change.state).toBe(ProposalState.Applying)
    expect(() => change.cancel()).toThrow()

    change.markUncertain()
    change.commit()

    expect(change.state).toBe(ProposalState.Committed)
    expect(() => change.begin('ABC123', 1000)).toThrow()
  })

  it('expira exatamente no limite sem permitir aplicação', () => {
    const change = proposal()

    expect(() => change.expire(change.expiresAt - 1)).toThrow()
    expect(() => change.begin(change.code, change.expiresAt)).toThrow()

    change.expire(change.expiresAt)

    expect(change.state).toBe(ProposalState.Expired)
  })

  it('distingue cancelamento de descarte de intenção incerta', () => {
    const cancelled = proposal()

    cancelled.cancel()

    expect(cancelled.state).toBe(ProposalState.Cancelled)

    const uncertain = proposal()

    uncertain.begin(uncertain.code, 1000)
    uncertain.markUncertain()

    expect(() => uncertain.dismiss('FFFFFF')).toThrow()

    uncertain.dismiss(uncertain.code)

    expect(uncertain.state).toBe(ProposalState.Dismissed)
  })

  it('reconstitui intenção em andamento preservando IDs e sem reiniciar validade', () => {
    const change = proposal()

    change.begin(change.code, 1000)

    const restored = ChangeProposalFactory.rehydrate(change.snapshot)

    expect(restored.snapshot).toEqual(change.snapshot)
    expect(Object.isFrozen(restored.change)).toBe(true)
    expect(() =>
      ChangeProposalFactory.rehydrate({
        ...change.snapshot,
        code: 'invalid',
      }),
    ).toThrow()
  })
})

describe('alteração singular da proposta', () => {
  it('exige before somente na edição e protege a identidade da candidatura', () => {
    const original = proposal()

    const before = original.change.after

    expect(() =>
      ChangeProposalFactory.rehydrate({
        ...original.snapshot,
        kind: ProposalKind.Edit,
      }),
    ).toThrow('anteriores')
    expect(() =>
      ChangeProposalFactory.rehydrate({
        ...original.snapshot,
        change: {
          before,
          after: before,
        },
      }),
    ).toThrow('anteriores')
    expect(() =>
      ChangeProposalFactory.rehydrate({
        ...original.snapshot,
        kind: ProposalKind.Edit,
        change: {
          before,
          after: {
            ...before,
            id: 'changed',
          },
        },
      }),
    ).toThrow('identidade')

    const edit = ChangeProposalFactory.rehydrate({
      ...original.snapshot,
      kind: ProposalKind.Edit,
      change: {
        before,
        after: {
          ...before,
          opportunity: {
            ...before.opportunity,
            title: 'Novo',
          },
        },
      },
    })

    expect(edit.change.before?.id).toBe(edit.change.after.id)
    expect(Object.isFrozen(edit.change.after.opportunity)).toBe(true)
  })
})
