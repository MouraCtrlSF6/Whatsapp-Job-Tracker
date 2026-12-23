import { BusinessError } from '../errors.js'
import type { ApplicationSnapshot } from '../job-applications/job-application.js'
import { AggregateRoot } from '../primitives/aggregate-root.js'
import { enumField, textField } from '../validation.js'
import type { ProposalSnapshot } from './proposal-snapshot.js'
import { ProposalKind, ProposalState } from './proposal-values.js'
import { ConfirmationCode } from './value-objects/confirmation-code.js'
import {
  ProposalDraft,
  type ProposalDraftSnapshot,
} from './value-objects/proposal-draft.js'
import { ProposalExpiration } from './value-objects/proposal-expiration.js'
import {
  ProposalMessages,
  type IProposalMessageReference,
} from './value-objects/proposal-messages.js'
import {
  ProposedChange,
  type ProposedChangeSnapshot,
} from './value-objects/proposed-change.js'

class ChangeProposal extends AggregateRoot {
  private readonly _kind: ProposalKind
  private readonly _scope: string
  private readonly _conversationId: string
  private _expiration: ProposalExpiration
  private _messages: ProposalMessages
  private _state: ProposalState
  private _draft?: ProposalDraft
  private _code?: ConfirmationCode
  private _retiredCodes: readonly ConfirmationCode[] = []
  private _change?: ProposedChange
  private _closed = false

  public constructor(input: ProposalSnapshot) {
    super(textField(input.id, 'proposalId', 200))

    this._kind = enumField(input.kind, 'kind', Object.values(ProposalKind))
    this._scope = textField(input.scope, 'scope', 1000)
    this._conversationId = textField(
      input.conversationId,
      'conversationId',
      200,
    )
    this._expiration = new ProposalExpiration(input.expiresAt)
    this._state = enumField(input.state, 'state', Object.values(ProposalState))
    this._messages = new ProposalMessages(this.conversationId, input.messages)

    if (input.state === ProposalState.Draft) {
      this._draft = new ProposalDraft(input.draft)
    } else {
      this._code = new ConfirmationCode(input.code)
      this._retiredCodes = (input.retiredCodes ?? []).map(
        (code) => new ConfirmationCode(code),
      )
      this._change = new ProposedChange(input.change, this.kind)

      if (this._retiredCodes.some((code) => code.equals(this._code))) {
        throw new BusinessError(
          'Um código de confirmação anterior não pode ser reativado.',
        )
      }
    }
  }

  public get code(): string | undefined {
    return this._code?.value
  }

  public get kind(): ProposalKind {
    return this._kind
  }

  public get scope(): string {
    return this._scope
  }

  public get conversationId(): string {
    return this._conversationId
  }

  public get expiresAt(): number {
    return this._expiration.expiresAt
  }

  public get state(): ProposalState {
    return this._state
  }

  public get draft(): ProposalDraft | undefined {
    return this._draft
  }

  public get change(): ProposedChangeSnapshot | undefined {
    return this._change?.snapshot
  }

  public get messages(): readonly IProposalMessageReference[] {
    return this._messages.references
  }

  public get isClosed(): boolean {
    return this._closed
  }

  public get snapshot(): ProposalSnapshot {
    this.ensureOpen()

    const metadata = {
      id: this.id,
      kind: this.kind,
      scope: this.scope,
      conversationId: this.conversationId,
      expiresAt: this.expiresAt,
      messages: this.messages,
    }

    if (this._state === ProposalState.Draft) {
      return Object.freeze({
        ...metadata,
        state: this._state,
        draft: this._draft!.snapshot,
      })
    }

    return Object.freeze({
      ...metadata,
      state: this._state,
      code: this._code!.value,
      ...(this._retiredCodes.length && {
        retiredCodes: Object.freeze(
          this._retiredCodes.map((code) => code.value),
        ),
      }),
      change: this._change!.snapshot,
    })
  }

  public updateDraft(input: ProposalDraftSnapshot): void {
    this.ensureActive()
    this.ensureState(ProposalState.Draft)
    this._draft = this._draft!.update(input)
    this._expiration = ProposalExpiration.start()
  }

  public prepare(change: ProposedChangeSnapshot, code: string): void {
    this.ensureActive()
    this.ensureState(ProposalState.Draft)

    const proposed = new ProposedChange(change, this.kind)
    const confirmation = new ConfirmationCode(code)

    this._draft!.ensureApplicationId(proposed.snapshot.after.id)
    this._change = proposed
    this._code = confirmation
    this._draft = undefined
    this._state = ProposalState.Prepared
    this._expiration = ProposalExpiration.start()
  }

  public revise(after: ApplicationSnapshot, code: string): void {
    this.ensureActive()
    this.ensureState(ProposalState.Prepared)

    const confirmation = new ConfirmationCode(code)

    if (
      this._code!.equals(confirmation) ||
      this._retiredCodes.some((retired) => retired.equals(confirmation))
    ) {
      throw new BusinessError('A revisão exige um novo código de confirmação.')
    }

    this._change = this._change!.revise(after)
    this._retiredCodes = [...this._retiredCodes, this._code!]
    this._code = confirmation
    this._expiration = ProposalExpiration.start()
  }

  public addMessageReference(reference: IProposalMessageReference): void {
    this.ensureActive()

    const messages = this._messages.add(this.conversationId, reference)

    if (messages !== this._messages) {
      this._messages = messages
      this._expiration = ProposalExpiration.start()
    }
  }

  public matchesCode(code: string): boolean {
    return (
      !this.isClosed &&
      !this.isExpired() &&
      (this._code?.isMatching(code) ?? false)
    )
  }

  public isExpired(): boolean {
    return this._expiration.isExpired()
  }

  public begin(code: string): void {
    this.ensureActive()
    this.ensureState(ProposalState.Prepared)

    if (!this.matchesCode(code)) {
      throw new BusinessError('Código inválido ou proposta expirada.')
    }

    this._state = ProposalState.Applying
    this._expiration = ProposalExpiration.start()
  }

  public markUncertain(): void {
    this.ensureActive()
    this.ensureInFlight()
    this._state = ProposalState.Uncertain
    this._expiration = ProposalExpiration.start()
  }

  public commit(): void {
    this.ensureOpen()
    this.ensureInFlight()
    this._closed = true
  }

  public cancel(): void {
    this.ensureActive()
    this.ensurePending()
    this._closed = true
  }

  public expire(): void {
    this.ensureOpen()
    this.ensurePending()

    if (!this.isExpired()) {
      throw new BusinessError('A proposta ainda não expirou.')
    }

    this._closed = true
  }

  public dismiss(code: string): void {
    this.ensureActive()
    this.ensureInFlight()

    if (!this.matchesCode(code)) {
      throw new BusinessError('Código diferente da proposta atual.')
    }

    this._closed = true
  }

  private ensureOpen(): void {
    if (this.isClosed) {
      throw new BusinessError('A proposta está encerrada.')
    }
  }

  private ensureActive(): void {
    this.ensureOpen()

    if (this.isExpired()) {
      throw new BusinessError('A proposta expirou.')
    }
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

  private ensurePending(): void {
    if (
      this.state !== ProposalState.Draft &&
      this.state !== ProposalState.Prepared
    ) {
      throw new BusinessError('Transição de proposta inválida.')
    }
  }
}

export { ChangeProposal }
