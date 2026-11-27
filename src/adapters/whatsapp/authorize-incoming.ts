import {
  jidNormalizedUser,
  normalizeMessageContent,
  type WAMessage,
} from 'baileys'

import type { IncomingMessage } from '../../application/models.js'

async function authorizeIncoming(
  message: WAMessage,
  phone: string,
  resolveLid: (jid: string) => Promise<string | null>,
): Promise<IncomingMessage | undefined> {
  const jid = message.key.remoteJid

  if (
    !jid ||
    !message.key.id ||
    message.key.fromMe ||
    message.key.participant ||
    !/@(s\.whatsapp\.net|lid)$/.test(jid)
  ) {
    return
  }

  const sender = await senderPhone(
    message,
    jid,
    resolveLid,
  )

  if (jidNormalizedUser(sender) !== `${phone}@s.whatsapp.net`) {
    return
  }

  const content = normalizeMessageContent(message.message)

  const text = content?.conversation ?? content?.extendedTextMessage?.text

  if (!text?.trim()) {
    return
  }

  return {
    id: `${phone}:${message.key.id}`,
    replyTo: jid,
    text: text.trim(),
  }
}

async function senderPhone(
  message: WAMessage,
  jid: string,
  resolveLid: (jid: string) => Promise<string | null>,
): Promise<string> {
  if (!jid.endsWith('@lid')) {
    return jid
  }

  const alternate = message.key.remoteJidAlt

  if (alternate?.endsWith('@s.whatsapp.net')) {
    return alternate
  }

  return (await resolveLid(jid)) ?? ''
}

export { authorizeIncoming }
