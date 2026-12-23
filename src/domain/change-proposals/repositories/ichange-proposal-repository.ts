import type { ChangeProposal } from '../change-proposal.js'
import { BusinessError } from '../../errors.js'

interface IStoredProposal {
  readonly proposal: ChangeProposal
  readonly version: string
}

class ProposalCodeConflictError extends BusinessError {
  public constructor() {
    super('O código já está reservado para uma proposta desta conversa.')
  }
}

class ProposalTargetConflictError extends BusinessError {
  public constructor() {
    super(
      'Já existe uma proposta ativa para esta candidatura ou oportunidade nesta conversa.',
    )
  }
}

interface IChangeProposalRepository {
  findById(
    conversationId: string,
    id: string,
  ): Promise<IStoredProposal | undefined>
  findByCode(
    conversationId: string,
    code: string,
  ): Promise<IStoredProposal | undefined>
  findByApplicationId(
    conversationId: string,
    id: string,
  ): Promise<IStoredProposal | undefined>
  findByConversation(conversationId: string): Promise<IStoredProposal[]>
  findInProgress(): Promise<IStoredProposal[]>
  add(proposal: ChangeProposal): Promise<boolean>
  save(proposal: ChangeProposal, version: string): Promise<void>
  remove(proposal: ChangeProposal, version: string): Promise<void>
}

export { ProposalCodeConflictError, ProposalTargetConflictError }

export type { IChangeProposalRepository, IStoredProposal }
