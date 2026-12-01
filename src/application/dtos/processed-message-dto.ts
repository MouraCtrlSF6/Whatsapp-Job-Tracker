import type { MessageState } from '../enums/message-state.js'

class ProcessedMessageDto {
  constructor(
    public readonly state: MessageState,
    public readonly reply?: string,
  ) {}
}

export { ProcessedMessageDto }
