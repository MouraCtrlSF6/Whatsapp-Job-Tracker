import { describe, expect, it } from 'vitest'
import { ProposalKind } from '../../../../src/domain/change-proposals/proposal-values.js'
import { changeForJob, job } from '../../../support/fakes.js'
import { ProposedChange } from '../../../../src/domain/change-proposals/value-objects/proposed-change.js'

describe('ProposedChange', () => {
  it('valida a mudança e mantém o before original por toda revisão', () => {
    const { after } = changeForJob(job, 'application')
    const original = new ProposedChange(
      { before: after, after },
      ProposalKind.Edit,
    )
    const revised = original.revise({
      ...after,
      opportunity: { ...after.opportunity, title: 'Revised' },
    })

    expect(revised.snapshot.before).toEqual(after)
    expect(revised.snapshot.after.opportunity.title).toBe('Revised')
    expect(original.snapshot.after).toEqual(after)
    expect(() => revised.revise({ ...after, id: 'different' })).toThrow(
      'identidade',
    )
    expect(() => new ProposedChange({ after }, ProposalKind.Edit)).toThrow(
      'anteriores',
    )
    expect(
      () => new ProposedChange({ before: after, after }, ProposalKind.Create),
    ).toThrow('anteriores')
  })
})
