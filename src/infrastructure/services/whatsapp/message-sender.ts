import type { SentMessageKey } from '../../../application/dtos/registration-metadata.js'

interface MessageSender {
  send(
    destination: string,
    text: string,
    sent?: (key: SentMessageKey) => void,
  ): Promise<void>
  delete?(key: SentMessageKey): Promise<void>
}

export type { MessageSender }
