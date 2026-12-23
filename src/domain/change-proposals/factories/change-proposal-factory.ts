import { exactSnapshot } from '../../primitives/exact-snapshot.js'
import { ChangeProposal } from '../change-proposal.js'
import type {
  IProposalIdentity,
  ProposalSnapshot,
} from '../proposal-snapshot.js'
import { ProposalState } from '../proposal-values.js'
import type { ProposalDraftSnapshot } from '../value-objects/proposal-draft.js'
import { ProposalExpiration } from '../value-objects/proposal-expiration.js'
import type { ProposedChangeSnapshot } from '../value-objects/proposed-change.js'

interface ICreateProposal extends IProposalIdentity {
  readonly code: string
  readonly change: ProposedChangeSnapshot
}

interface ICreateDraftProposal extends IProposalIdentity {
  readonly draft?: ProposalDraftSnapshot
}

class ChangeProposalFactory {
  public static createDraft(input: ICreateDraftProposal): ChangeProposal {
    return new ChangeProposal({
      ...input,
      draft: input.draft ?? {},
      state: ProposalState.Draft,
      expiresAt: ProposalExpiration.start().expiresAt,
      messages: [],
    })
  }

  public static create(input: ICreateProposal): ChangeProposal {
    return new ChangeProposal({
      ...input,
      state: ProposalState.Prepared,
      expiresAt: ProposalExpiration.start().expiresAt,
      messages: [],
    })
  }

  public static rehydrate(input: ProposalSnapshot): ChangeProposal {
    const proposal = new ChangeProposal(input)

    exactSnapshot(
      {
        id: input.id,
        scope: input.scope,
        conversationId: input.conversationId,
        code: input.state === ProposalState.Draft ? undefined : input.code,
      },
      {
        id: proposal.id,
        scope: proposal.scope,
        conversationId: proposal.conversationId,
        code: proposal.code,
      },
    )

    return proposal
  }
}

export { ChangeProposalFactory }
