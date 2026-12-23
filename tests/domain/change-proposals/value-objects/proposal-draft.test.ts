import { describe, expect, it } from 'vitest'
import { ProposalDraft } from '../../../../src/domain/change-proposals/value-objects/proposal-draft.js'

describe('ProposalDraft', () => {
  it('mescla dados parciais em cópia imutável sem trocar a identidade conhecida', () => {
    const first = new ProposalDraft({
      id: 'internal-id',
      opportunity: { title: 'Engineer' },
    })
    const patch = { opportunity: { company: 'Example' } }
    const second = first.update(patch)

    patch.opportunity.company = 'Mutated'

    expect(first.snapshot).toEqual({
      id: 'internal-id',
      opportunity: { title: 'Engineer' },
    })
    expect(second.snapshot).toEqual({
      id: 'internal-id',
      opportunity: { title: 'Engineer', company: 'Example' },
    })
    expect(Object.isFrozen(second.snapshot.opportunity)).toBe(true)
    expect(() => first.update({ id: 'another-id' })).toThrow('identidade')
  })
})
