import type { MessageCleanupAction } from '../enums/message-cleanup-action.js'

interface MessageCleanupMetadata {
  action: MessageCleanupAction
  proposalId?: string
  expiresAt?: number
}

export type { MessageCleanupMetadata }
