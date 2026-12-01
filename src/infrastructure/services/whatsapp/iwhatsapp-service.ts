import type { MessageSender } from './message-sender.js'

abstract class IWhatsAppService implements MessageSender {
  abstract start(): Promise<void>
  abstract pause(): Promise<void>
  abstract stop(): Promise<void>
  abstract send(destination: string, text: string): Promise<void>
}

export { IWhatsAppService }
