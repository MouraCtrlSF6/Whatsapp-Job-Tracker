import type { Clock } from '../../../shared-kernel/contracts/clock.js'
import type { IdGenerator } from '../../../shared-kernel/contracts/id-generator.js'
import type { OperationalLogger } from '../../../shared-kernel/contracts/operational-logger.js'
import type { BotReply } from '../../dtos/bot-reply.js'
import type { SentMessageKey } from '../../dtos/sent-message-key.js'
import { MessageCleanupAction } from '../../enums/message-cleanup-action.js'
import { ReplyKind } from '../../enums/reply-kind.js'
import type {
  MessageCleanupStore,
  ProposalMessageFlow,
} from './contracts/message-cleanup-store.js'
import { IMessageCleanupService } from './imessage-cleanup-service.js'

class MessageCleanupService extends IMessageCleanupService {
  constructor(
    private readonly _store: MessageCleanupStore,
    private readonly _clock: Clock,
    private readonly _ids: IdGenerator,
    private readonly _logger: OperationalLogger,
  ) {
    super()
  }

  prepare(messageId: string, reply: BotReply): void {
    const active = this.current(reply)

    if (reply.kind === ReplyKind.Committed) {
      this.committed(messageId, reply, active)

      return
    }

    if (reply.cleanup?.action === MessageCleanupAction.End) {
      this._store.abandon()

      return
    }

    if (!reply.cleanup && reply.kind !== ReplyKind.Proposal) {
      return
    }

    const flow =
      reply.cleanup?.action === MessageCleanupAction.Start
        ? this.newFlow()
        : (active ?? this.newFlow())

    this.bindProposal(flow, reply)
    this._store.activate(flow)
    this._store.prepareDelivery(messageId, {
      flowId: flow.id,
      final: false,
    })
  }

  record(messageId: string, key: SentMessageKey): void {
    try {
      this._store.record(messageId, key)
    } catch {
      this._logger.error('message_cleanup_record_failed')
    }
  }

  async delivered(
    messageId: string,
    remove: (key: SentMessageKey) => Promise<void>,
  ): Promise<void> {
    for (const key of this._store.claimCleanup(messageId)) {
      try {
        await remove(key)
      } catch {
        this._logger.error('message_cleanup_delete_failed')
      }
    }
  }

  private current(reply: BotReply): ProposalMessageFlow | undefined {
    const flow = this._store.active()

    if (reply.kind === ReplyKind.Committed) {
      return flow
    }

    if (flow?.proposalId && flow.proposalId === reply.cleanup?.proposalId) {
      flow.expiresAt = reply.cleanup.expiresAt ?? flow.expiresAt
    }

    if (flow && flow.expiresAt <= this._clock.now()) {
      this._store.abandon()

      return undefined
    }

    return flow
  }

  private newFlow(): ProposalMessageFlow {
    return {
      id: this._ids.next(),
      expiresAt: this._clock.now() + 15 * 60000,
    }
  }

  private bindProposal(flow: ProposalMessageFlow, reply: BotReply): void {
    if (reply.kind === ReplyKind.Proposal) {
      flow.proposalId = reply.proposal.id
      flow.expiresAt = reply.proposal.expiresAt
    }
  }

  private committed(
    messageId: string,
    reply: Extract<BotReply, { kind: ReplyKind.Committed }>,
    active: ProposalMessageFlow | undefined,
  ): void {
    this._store.abandon()

    if (!active?.proposalId || active.proposalId !== reply.proposalId) {
      return
    }

    this._store.prepareDelivery(messageId, {
      flowId: active.id,
      final: true,
    })
  }
}

export { MessageCleanupService }
