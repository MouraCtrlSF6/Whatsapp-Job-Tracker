import { BusinessError } from '../errors.js'
import { AggregateRoot } from '../primitives/aggregate-root.js'
import { enumField, textField } from '../validation.js'
import { ProposalKind, ProposalState } from './proposal-values.js'
import {
  proposedChange,
  type ProposedChange,
} from './value-objects/proposed-change.js'

interface ProposalSnapshot {
  readonly id: string
  readonly code: string
  readonly kind: ProposalKind
  readonly scope: string
  readonly expiresAt: number
  readonly state: ProposalState
  readonly change: ProposedChange
}

class ChangeProposal extends AggregateRoot {
  private readonly _code: string

  private readonly _kind: ProposalKind

  private readonly _scope: string

  private readonly _expiresAt: number

  private readonly _change: ProposedChange

  private _state: ProposalState

  constructor(input: ProposalSnapshot) {
    super(textField(
      input.id,
      'proposalId',
      200
    ))

    this.validateMetadata(input)
    this._code = input.code
    this._kind = enumField(
      input.kind,
      'kind',
      Object.values(ProposalKind)
    )
    this._scope = textField(
      input.scope,
      'scope',
      1000
    )
    this._expiresAt = input.expiresAt
    this._state = enumField(
      input.state,
      'state',
      Object.values(ProposalState)
    )
    this._change = proposedChange(input.change, this.kind)
  }

  get code(): string {
    return this._code
  }

  get kind(): ProposalKind {
    return this._kind
  }

  get scope(): string {
    return this._scope
  }

  get expiresAt(): number {
    return this._expiresAt
  }

  get state(): ProposalState {
    return this._state
  }

  get change(): ProposedChange {
    return this._change
  }

  get snapshot(): ProposalSnapshot {
    return Object.freeze({
      id: this.id,
      code: this.code,
      kind: this.kind,
      scope: this.scope,
      expiresAt: this.expiresAt,
      state: this.state,
      change: this.change,
    })
  }

  matchesCode(code: string): boolean {
    return this.code === code.toUpperCase()
  }

  isExpired(now: number): boolean {
    return this.expiresAt <= now
  }

  begin(code: string, now: number): void {
    this.ensureState(ProposalState.Prepared)

    if (!this.matchesCode(code) || this.isExpired(now)) {
      throw new BusinessError('Código inválido ou proposta expirada.')
    }

    this._state = ProposalState.Applying
  }

  markUncertain(): void {
    this.ensureInFlight()
    this._state = ProposalState.Uncertain
  }

  commit(): void {
    this.ensureInFlight()
    this._state = ProposalState.Committed
  }

  cancel(): void {
    this.ensureState(ProposalState.Prepared)
    this._state = ProposalState.Cancelled
  }

  expire(now: number): void {
    this.ensureState(ProposalState.Prepared)

    if (!this.isExpired(now)) {
      throw new BusinessError('A proposta ainda não expirou.')
    }

    this._state = ProposalState.Expired
  }

  dismiss(code: string): void {
    this.ensureInFlight()

    if (!this.matchesCode(code)) {
      throw new BusinessError('Código diferente da proposta atual.')
    }

    this._state = ProposalState.Dismissed
  }

  private ensureState(state: ProposalState): void {
    if (this.state !== state) {
      throw new BusinessError('Transição de proposta inválida.')
    }
  }

  private ensureInFlight(): void {
    if (
      this.state !== ProposalState.Applying &&
      this.state !== ProposalState.Uncertain
    ) {
      throw new BusinessError(
        'Não há gravação em andamento para essa proposta.',
      )
    }
  }

  private validateMetadata(input: ProposalSnapshot): void {
    if (!/^[A-F\d]{6}$/.test(input.code)) {
      throw new BusinessError('Código de confirmação inválido.')
    }

    if (!Number.isSafeInteger(input.expiresAt) || input.expiresAt <= 0) {
      throw new BusinessError('Expiração de proposta inválida.')
    }
  }
}

export { ChangeProposal }

export type { ProposalSnapshot }
