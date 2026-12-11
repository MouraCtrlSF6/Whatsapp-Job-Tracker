import type { SentMessageKey } from '../../../dtos/sent-message-key.js'

interface ProposalMessageFlow {
  id: string
  proposalId?: string
  expiresAt: number
}

interface MessageCleanupDelivery {
  flowId: string
  final: boolean
}

abstract class MessageCleanupStore {
  abstract active(): ProposalMessageFlow | undefined

  abstract activate(flow: ProposalMessageFlow): void

  abstract abandon(): void

  abstract prepareDelivery(id: string, delivery: MessageCleanupDelivery): void

  abstract delivery(id: string): MessageCleanupDelivery | undefined

  abstract record(id: string, key: SentMessageKey): void

  abstract claimCleanup(id: string): SentMessageKey[]
}

export { MessageCleanupStore }

export type { ProposalMessageFlow, MessageCleanupDelivery }
