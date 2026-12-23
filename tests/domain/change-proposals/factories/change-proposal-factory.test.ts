import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ChangeProposalFactory } from '../../../../src/domain/change-proposals/factories/change-proposal-factory.js'
import { ProposalKind } from '../../../../src/domain/change-proposals/proposal-values.js'
import { changeForJob, job } from '../../../support/fakes.js'

const startedAt = 1000
const duration = 900_000
const metadata = {
  id: 'proposal',
  conversationId: 'example@g.us',
  kind: ProposalKind.Create,
  scope: 'Painel',
}
const message = {
  id: 'message',
  conversationId: metadata.conversationId,
}
const change = changeForJob(job, 'app')

function prepared() {
  return ChangeProposalFactory.create({
    ...metadata,
    code: 'ABC123',
    change,
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(startedAt)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('ChangeProposalFactory', () => {
  it('reidrata os quatro estados com referências, vencimento e códigos anteriores', () => {
    const draft = ChangeProposalFactory.createDraft(metadata)
    draft.updateDraft({ id: 'app' })
    const pending = prepared()
    pending.revise(change.after, 'DEF456')
    pending.addMessageReference(message)
    const applying = prepared()
    applying.begin('ABC123')
    const uncertain = prepared()
    uncertain.begin('ABC123')
    uncertain.markUncertain()
    vi.setSystemTime(startedAt + 400)

    for (const proposal of [draft, pending, applying, uncertain]) {
      const snapshot = JSON.parse(JSON.stringify(proposal.snapshot))
      const restored = ChangeProposalFactory.rehydrate(snapshot)

      expect(restored.snapshot).toEqual(proposal.snapshot)
      expect(restored.expiresAt).toBe(startedAt + duration)
    }

    const restored = ChangeProposalFactory.rehydrate(pending.snapshot)

    expect(() => restored.revise(change.after, 'ABC123')).toThrow()
  })
})
