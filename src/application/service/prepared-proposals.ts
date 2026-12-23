import type { ChangeProposal } from '../../domain/change-proposals/change-proposal.js'
import { ChangeProposalFactory } from '../../domain/change-proposals/factories/change-proposal-factory.js'
import {
  ProposalCodeConflictError,
  type IChangeProposalRepository,
  type IStoredProposal,
} from '../../domain/change-proposals/repositories/ichange-proposal-repository.js'
import { ProposalState } from '../../domain/change-proposals/proposal-values.js'
import { BusinessError } from '../../domain/errors.js'
import type { ApplicationSnapshot } from '../../domain/job-applications/job-application.js'
import type { IRandomCodeGenerator } from '../../shared-kernel/contracts/irandom-code-generator.js'

const CODE_ATTEMPTS = 5

async function addPreparedProposal(
  repository: IChangeProposalRepository,
  codeGenerator: IRandomCodeGenerator,
  input: Omit<Parameters<typeof ChangeProposalFactory.create>[0], 'code'>,
): Promise<ChangeProposal> {
  for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt++) {
    const proposal = ChangeProposalFactory.create({
      ...input,
      code: codeGenerator.next(),
    })

    if (await repository.add(proposal)) {
      return proposal
    }
  }

  throw new BusinessError(
    'Não consegui reservar um código para a proposta. Tente novamente.',
  )
}

async function revisePreparedProposal(
  repository: IChangeProposalRepository,
  codeGenerator: IRandomCodeGenerator,
  stored: IStoredProposal,
  after: ApplicationSnapshot,
): Promise<ChangeProposal> {
  const { snapshot } = stored.proposal

  if (snapshot.state !== ProposalState.Prepared) {
    throw new BusinessError('A proposta já não pode ser corrigida.')
  }

  for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt++) {
    const code = codeGenerator.next()

    if (code === snapshot.code || snapshot.retiredCodes?.includes(code)) {
      continue
    }

    const proposal = ChangeProposalFactory.rehydrate(snapshot)

    proposal.revise(after, code)

    try {
      await repository.save(proposal, stored.version)

      return proposal
    } catch (error) {
      if (!(error instanceof ProposalCodeConflictError)) {
        throw error
      }
    }
  }

  throw new BusinessError(
    'Não consegui reservar outro código para a proposta. Tente novamente.',
  )
}

export { addPreparedProposal, revisePreparedProposal }
