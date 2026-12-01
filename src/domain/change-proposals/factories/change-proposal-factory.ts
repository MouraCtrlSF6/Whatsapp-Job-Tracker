import { BusinessError } from '../../errors.js'
import { exactSnapshot } from '../../primitives/exact-snapshot.js'
import { ChangeProposal, type ProposalSnapshot } from '../change-proposal.js'
import { ProposalState } from '../proposal-values.js'

class ChangeProposalFactory {
  static create(
    input: Omit<ProposalSnapshot, 'expiresAt' | 'state'>,
    now: number,
  ): ChangeProposal {
    if (!Number.isSafeInteger(now) || now < 0) {
      throw new BusinessError('Horário de criação inválido.')
    }

    return new ChangeProposal({
      ...input,
      expiresAt: now + 15 * 60000,
      state: ProposalState.Prepared,
    })
  }

  static rehydrate(input: ProposalSnapshot): ChangeProposal {
    const proposal = new ChangeProposal(input)

    exactSnapshot(
      {
        id: input.id,
        scope: input.scope,
      },
      {
        id: proposal.id,
        scope: proposal.scope,
      },
    )

    return proposal
  }
}

export { ChangeProposalFactory }
