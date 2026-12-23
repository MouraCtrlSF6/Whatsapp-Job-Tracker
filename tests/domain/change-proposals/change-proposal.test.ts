import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ChangeProposalFactory } from '../../../src/domain/change-proposals/factories/change-proposal-factory.js'
import {
  ProposalKind,
  ProposalState,
} from '../../../src/domain/change-proposals/proposal-values.js'
import { ApplicationStatus } from '../../../src/domain/job-applications/application-status.js'
import { JobRegion } from '../../../src/domain/job-applications/opportunity-values.js'
import { changeForJob, job } from '../../support/fakes.js'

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

describe('ChangeProposal', () => {
  it('acumula dados parciais e preserva a identidade e as referências ao preparar', () => {
    const proposal = ChangeProposalFactory.createDraft({
      ...metadata,
      draft: { id: 'app' },
    })

    expect(proposal.code).toBeUndefined()
    expect(proposal.change).toBeUndefined()
    expect(() => proposal.begin('ABC123')).toThrow()

    proposal.updateDraft({ opportunity: { title: job.title } })
    proposal.addMessageReference(message)
    vi.setSystemTime(startedAt + 100)
    proposal.updateDraft({ opportunity: { company: job.company } })

    expect(proposal.draft?.snapshot).toEqual({
      id: 'app',
      opportunity: {
        title: job.title,
        company: job.company,
      },
    })
    expect(proposal.expiresAt).toBe(startedAt + 100 + duration)
    expect(() =>
      proposal.prepare(
        {
          after: {
            ...change.after,
            id: 'different',
          },
        },
        'ABC123',
      ),
    ).toThrow('identidade')

    vi.setSystemTime(startedAt + 200)
    proposal.prepare(change, 'ABC123')
    expect(proposal.id).toBe(metadata.id)
    expect(proposal.scope).toBe(metadata.scope)
    expect(proposal.conversationId).toBe(metadata.conversationId)
    expect(proposal.state).toBe(ProposalState.Prepared)
    expect(proposal.draft).toBeUndefined()
    expect(proposal.change?.after).toEqual(change.after)
    expect(proposal.messages).toEqual([message])
    expect(proposal.expiresAt).toBe(startedAt + 200 + duration)
  })

  it('preserva o before original e exige o último código após duas correções', () => {
    const before = change.after
    const proposal = ChangeProposalFactory.create({
      ...metadata,
      kind: ProposalKind.Edit,
      code: 'ABC123',
      change: {
        before,
        after: before,
      },
    })
    const independent = prepared()
    const afterStatus = {
      ...before,
      status: ApplicationStatus.Applied,
    }
    const afterRegion = {
      ...afterStatus,
      opportunity: {
        ...afterStatus.opportunity,
        region: JobRegion.NorthAmerica,
      },
    }

    vi.setSystemTime(startedAt + 100)
    proposal.revise(afterStatus, 'ABC124')
    expect(() => proposal.revise(afterRegion, 'ABC124')).toThrow()
    expect(() => proposal.revise(afterRegion, 'ABC123')).toThrow()
    vi.setSystemTime(startedAt + 200)
    proposal.revise(afterRegion, 'ABC125')

    expect(proposal.change?.before).toEqual(before)
    expect(proposal.change?.after).toEqual(afterRegion)
    expect(proposal.expiresAt).toBe(startedAt + 200 + duration)
    expect(independent.expiresAt).toBe(startedAt + duration)
    expect(() => proposal.begin('ABC123')).toThrow()
    expect(() => proposal.begin('ABC124')).toThrow()
    proposal.begin('abc125')
    expect(proposal.state).toBe(ProposalState.Applying)
    expect(() => proposal.begin('ABC125')).toThrow()
    expect(() => proposal.revise(afterRegion, 'ABC126')).toThrow()
  })

  it('renova o prazo nas mutações e mantém o vencimento em leitura e duplicata', () => {
    const proposal = prepared()

    vi.setSystemTime(startedAt + 100)
    proposal.addMessageReference(message)
    expect(proposal.expiresAt).toBe(startedAt + 100 + duration)

    vi.setSystemTime(startedAt + 200)
    proposal.addMessageReference(message)
    expect(proposal.expiresAt).toBe(startedAt + 100 + duration)
    expect(proposal.snapshot.expiresAt).toBe(startedAt + 100 + duration)

    proposal.begin('ABC123')
    expect(proposal.expiresAt).toBe(startedAt + 200 + duration)

    vi.setSystemTime(startedAt + 300)
    proposal.markUncertain()
    expect(proposal.expiresAt).toBe(startedAt + 300 + duration)
  })

  it('não permite reanimar rascunho ou proposta expirada no limite do prazo', () => {
    const draft = ChangeProposalFactory.createDraft(metadata)
    const proposal = prepared()
    expect(() => proposal.expire()).toThrow()

    vi.setSystemTime(startedAt + duration)
    expect(proposal.isExpired()).toBe(true)
    expect(() => draft.updateDraft({ id: 'app' })).toThrow()
    expect(() => draft.prepare(change, 'ABC123')).toThrow()
    expect(() => proposal.revise(change.after, 'ABC124')).toThrow()
    expect(() => proposal.begin('ABC123')).toThrow()
    expect(() => proposal.addMessageReference(message)).toThrow()
    expect(proposal.expiresAt).toBe(startedAt + duration)

    proposal.expire()
    draft.expire()
    expect(proposal.isClosed).toBe(true)
    expect(draft.isClosed).toBe(true)
    expect(() => proposal.snapshot).toThrow()
    expect(() => draft.snapshot).toThrow()
  })

  it('mantém as referências depois de commit e bloqueia qualquer nova transição', () => {
    const proposal = prepared()
    proposal.addMessageReference(message)
    proposal.begin('ABC123')
    proposal.markUncertain()
    proposal.commit()

    expect(proposal.isClosed).toBe(true)
    expect(proposal.messages).toEqual([message])
    expect(proposal.matchesCode('ABC123')).toBe(false)
    expect(() => proposal.snapshot).toThrow()
    expect(() => proposal.begin('ABC123')).toThrow()
    expect(() => proposal.commit()).toThrow()
    expect(() => proposal.markUncertain()).toThrow()
    expect(() => proposal.addMessageReference(message)).toThrow()
  })

  it('cancela propostas sem execução e exige código para descartar gravação iniciada', () => {
    const draft = ChangeProposalFactory.createDraft(metadata)
    const cancelled = prepared()
    draft.cancel()
    cancelled.cancel()
    expect(draft.isClosed).toBe(true)
    expect(cancelled.isClosed).toBe(true)
    expect(() => draft.cancel()).toThrow()
    expect(() => cancelled.snapshot).toThrow()

    const uncertain = prepared()
    uncertain.begin('ABC123')
    uncertain.markUncertain()
    expect(() => uncertain.cancel()).toThrow()
    expect(() => uncertain.dismiss('FFFFFF')).toThrow()
    uncertain.dismiss('abc123')
    expect(uncertain.isClosed).toBe(true)
    expect(() => uncertain.dismiss('ABC123')).toThrow()
    expect(() => uncertain.snapshot).toThrow()
  })
})
