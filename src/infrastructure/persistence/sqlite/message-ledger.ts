import type { ProcessedMessageDto } from '../../../application/dtos/processed-message-dto.js'

interface MessageLedger {
  claim(id: string):
    | {
      fresh: true
    }
    | {
      fresh: false
      previous: ProcessedMessageDto
    }
  complete(id: string, reply: string): void
}

export type { MessageLedger }
