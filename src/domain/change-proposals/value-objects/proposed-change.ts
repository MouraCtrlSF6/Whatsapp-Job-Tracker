import { BusinessError } from '../../errors.js'
import { JobApplicationFactory } from '../../job-applications/factories/job-application-factory.js'
import type { ApplicationSnapshot } from '../../job-applications/job-application.js'
import { ProposalKind } from '../proposal-values.js'

interface ProposedChange {
  readonly before?: ApplicationSnapshot
  readonly after: ApplicationSnapshot
}

function proposedChange(
  input: ProposedChange,
  kind: ProposalKind,
): ProposedChange {
  const after = JobApplicationFactory.rehydrate(input.after).snapshot

  const before =
    input.before && JobApplicationFactory.rehydrate(input.before).snapshot

  if (before && before.id !== after.id) {
    throw new BusinessError(
      'Uma proposta não pode alterar a identidade do agregado.',
    )
  }

  if ((kind === ProposalKind.Create) === (before !== undefined)) {
    throw new BusinessError(
      'Os estados anteriores não correspondem ao tipo de proposta.',
    )
  }

  return Object.freeze({
    before,
    after,
  })
}

export { proposedChange }

export type { ProposedChange }
