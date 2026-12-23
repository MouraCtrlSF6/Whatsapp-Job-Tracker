import { BusinessError } from '../../errors.js'
import type { ApplicationSnapshot } from '../../job-applications/job-application.js'
import type { OpportunitySnapshot } from '../../job-applications/value-objects/opportunity.js'
import { textField } from '../../validation.js'

type ProposalDraftSnapshot = Partial<
  Omit<ApplicationSnapshot, 'opportunity'>
> & {
  readonly opportunity?: Partial<OpportunitySnapshot>
}

class ProposalDraft {
  private readonly _snapshot: ProposalDraftSnapshot

  public constructor(input: ProposalDraftSnapshot = {}) {
    this._snapshot = Object.freeze({
      ...input,
      ...(input.id !== undefined && {
        id: textField(input.id, 'applicationId', 200),
      }),
      ...(input.opportunity !== undefined && {
        opportunity: Object.freeze({ ...input.opportunity }),
      }),
    })
    Object.freeze(this)
  }

  public get snapshot(): ProposalDraftSnapshot {
    return this._snapshot
  }

  public update(input: ProposalDraftSnapshot): ProposalDraft {
    this.ensureApplicationId(input.id)

    return new ProposalDraft({
      ...this.snapshot,
      ...input,
      ...(this.snapshot.opportunity || input.opportunity
        ? {
            opportunity: { ...this.snapshot.opportunity, ...input.opportunity },
          }
        : {}),
    })
  }

  public ensureApplicationId(id: string | undefined): void {
    if (
      id !== undefined &&
      this.snapshot.id !== undefined &&
      id !== this.snapshot.id
    ) {
      throw new BusinessError(
        'Uma proposta não pode alterar a identidade do agregado.',
      )
    }
  }
}

export { ProposalDraft }

export type { ProposalDraftSnapshot }
