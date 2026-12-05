import type { MessageSender } from './message-sender.js'
import type { SentMessageKey } from '../../../application/dtos/registration-metadata.js'

abstract class IWhatsAppService implements MessageSender {
  abstract start(): Promise<void>
  abstract pause(): Promise<void>
  abstract stop(): Promise<void>
  abstract send(
    destination: string,
    text: string,
    sent?: (key: SentMessageKey) => void,
  ): Promise<void>
  abstract delete(key: SentMessageKey): Promise<void>
}

export { IWhatsAppService }
