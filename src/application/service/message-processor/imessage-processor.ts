import type { IncomingMessageDto } from '../../dtos/incoming-message-dto.js'

abstract class IMessageProcessor {
  abstract enqueue(message: IncomingMessageDto): Promise<void>

  abstract drain(): Promise<void>
}

export { IMessageProcessor }
