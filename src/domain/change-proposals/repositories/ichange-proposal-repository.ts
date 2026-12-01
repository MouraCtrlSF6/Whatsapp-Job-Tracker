import type { ChangeProposal } from '../change-proposal.js'

interface IChangeProposalRepository {
  pending(): ChangeProposal | undefined
  save(proposal: ChangeProposal): void
  remove(id: string): void
}

export type { IChangeProposalRepository }
