import { AggregateRoot } from '../primitives/aggregate-root.js'
import { enumField, textField } from '../validation.js'
import { ApplicationStatus } from './application-status.js'
import {
  Opportunity,
  type OpportunitySnapshot,
} from './value-objects/opportunity.js'

interface ApplicationSnapshot {
  readonly id: string
  readonly status: ApplicationStatus
  readonly opportunity: OpportunitySnapshot
}

class JobApplication extends AggregateRoot {
  private _opportunity: Opportunity

  private _status: ApplicationStatus

  constructor(input: ApplicationSnapshot) {
    super(textField(
      input.id,
      'applicationId',
      200
    ))
    this._opportunity = new Opportunity(input.opportunity)
    this._status = enumField(
      input.status,
      'status',
      Object.values(ApplicationStatus),
    )
  }

  get opportunity(): Opportunity {
    return this._opportunity
  }

  get snapshot(): ApplicationSnapshot {
    return Object.freeze({
      id: this.id,
      status: this._status,
      opportunity: this._opportunity.snapshot,
    })
  }

  changeStatus(status: ApplicationStatus): void {
    this._status = enumField(
      status,
      'status',
      Object.values(ApplicationStatus)
    )
  }

  replaceOpportunity(opportunity: OpportunitySnapshot): void {
    this._opportunity = new Opportunity(opportunity)
  }

  revise(status: ApplicationStatus, opportunity: OpportunitySnapshot): void {
    const validatedStatus = enumField(
      status,
      'status',
      Object.values(ApplicationStatus),
    )

    const validatedOpportunity = new Opportunity(opportunity)

    this._status = validatedStatus
    this._opportunity = validatedOpportunity
  }
}

export { JobApplication }

export type { ApplicationSnapshot }
