import { BusinessError } from '../../errors.js'
import { JobApplicationFactory } from '../../job-applications/factories/job-application-factory.js'
import type { ApplicationSnapshot } from '../../job-applications/job-application.js'
import { ProposalKind } from '../proposal-values.js'

type ProposedChangeSnapshot = {
  readonly before?: ApplicationSnapshot
  readonly after: ApplicationSnapshot
}

class ProposedChange {
  private readonly _snapshot: ProposedChangeSnapshot

  public constructor(
    input: ProposedChangeSnapshot,
    private readonly _kind: ProposalKind,
  ) {
    const after = JobApplicationFactory.rehydrate(input.after).snapshot
    const before =
      input.before && JobApplicationFactory.rehydrate(input.before).snapshot

    if (before && before.id !== after.id) {
      throw new BusinessError(
        'Uma proposta não pode alterar a identidade do agregado.',
      )
    }

    if ((_kind === ProposalKind.Create) === (before !== undefined)) {
      throw new BusinessError(
        'Os estados anteriores não correspondem ao tipo de proposta.',
      )
    }

    this._snapshot = Object.freeze({
      before,
      after,
    })
    Object.freeze(this)
  }

  public get snapshot(): ProposedChangeSnapshot {
    return this._snapshot
  }

  public revise(after: ApplicationSnapshot): ProposedChange {
    if (after.id !== this.snapshot.after.id) {
      throw new BusinessError(
        'Uma proposta não pode alterar a identidade do agregado.',
      )
    }

    return new ProposedChange(
      {
        before: this.snapshot.before,
        after,
      },
      this._kind,
    )
  }
}

export { ProposedChange }

export type { ProposedChangeSnapshot }
