import type { WAMessage } from 'baileys'
import { IncomingMessageDto } from '../../../../application/dtos/incoming-message-dto.js'

function incomingMessageFromWhatsApp(
  message: WAMessage,
  sender: string,
  text: string,
): IncomingMessageDto {
  const destination = message.key.remoteJid!

  return new IncomingMessageDto(
    `${destination}:${sender}:${message.key.id!}`,
    destination,
    text,
  )
}

export { incomingMessageFromWhatsApp }
