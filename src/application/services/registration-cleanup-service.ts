import type { Clock } from '../../shared-kernel/contracts/clock.js'
import type { IdGenerator } from '../../shared-kernel/contracts/id-generator.js'
import type { OperationalLogger } from '../../shared-kernel/contracts/operational-logger.js'
import { ProposalKind } from '../../domain/change-proposals/proposal-values.js'
import type { BotReply } from '../dtos/bot-reply.js'
import { RegistrationAction } from '../dtos/registration-metadata.js'
import { ReplyKind } from '../enums/reply-kind.js'
import type {
  RegistrationStore,
  RegistrationFlow,
} from '../contracts/registration-store.js'

class RegistrationCleanupService {
  constructor(
    private readonly _store: RegistrationStore,
    private readonly _clock: Clock,
    private readonly _ids: IdGenerator,
    private readonly _logger: OperationalLogger,
  ) {}

  prepare(messageId: string, reply: BotReply): void {
    const active = this.current(reply)

    if (reply.kind === ReplyKind.Committed) {
      this.committed(
        messageId,
        reply,
        active
      )

      return
    }

    if (this.endsFlow(reply)) {
      this._store.abandon()

      return
    }

    if (!this.belongsToRegistration(reply)) {
      return
    }

    const flow =
      reply.registration?.action === RegistrationAction.Start
        ? this.newFlow()
        : (active ?? this.newFlow())

    this.bindProposal(flow, reply)
    this._store.activate(flow)
    this._store.prepareDelivery(messageId, {
      flowId: flow.id,
      final: false,
    })
  }

  record(
    messageId: string,
    key: Parameters<RegistrationStore['record']>[1],
  ): void {
    try {
      this._store.record(messageId, key)
    } catch {
      this._logger.error('registration_message_record_failed')
    }
  }

  async delivered(
    messageId: string,
    remove: (key: Parameters<RegistrationStore['record']>[1]) => Promise<void>,
  ): Promise<void> {
    for (const key of this._store.claimCleanup(messageId)) {
      try {
        await remove(key)
      } catch {
        this._logger.error('registration_message_delete_failed')
      }
    }
  }

  private current(reply: BotReply): RegistrationFlow | undefined {
    const flow = this._store.active()

    if (reply.kind === ReplyKind.Committed) {
      return flow
    }

    if (
      flow?.proposalId &&
      flow.proposalId === reply.registration?.proposalId
    ) {
      flow.expiresAt = reply.registration.expiresAt ?? flow.expiresAt
    }

    if (flow && flow.expiresAt <= this._clock.now()) {
      this._store.abandon()

      return undefined
    }

    return flow
  }

  private newFlow(): RegistrationFlow {
    return {
      id: this._ids.next(),
      expiresAt: this._clock.now() + 15 * 60000,
    }
  }

  private endsFlow(reply: BotReply): boolean {
    return (
      reply.registration?.action === RegistrationAction.End ||
      (reply.kind === ReplyKind.Proposal &&
        reply.proposal.kind === ProposalKind.Edit)
    )
  }

  private belongsToRegistration(reply: BotReply): boolean {
    return (
      !!reply.registration ||
      (reply.kind === ReplyKind.Proposal &&
        reply.proposal.kind === ProposalKind.Create)
    )
  }

  private bindProposal(flow: RegistrationFlow, reply: BotReply): void {
    if (reply.kind === ReplyKind.Proposal) {
      flow.proposalId = reply.proposal.id
      flow.expiresAt = reply.proposal.expiresAt
    }
  }

  private committed(
    messageId: string,
    reply: Extract<BotReply, { kind: ReplyKind.Committed }>,
    active: RegistrationFlow | undefined,
  ): void {
    this._store.abandon()

    if (
      !active?.proposalId ||
      active.proposalId !== reply.proposalId ||
      reply.proposalKind !== ProposalKind.Create
    ) {
      return
    }

    this._store.prepareDelivery(messageId, {
      flowId: active.id,
      final: true,
    })
  }
}

export { RegistrationCleanupService }
