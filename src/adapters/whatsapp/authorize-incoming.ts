import {
  jidNormalizedUser,
  normalizeMessageContent,
  type WAMessage,
} from 'baileys'

import type { IncomingMessage } from '../../application/models.js'

import {
  BOT_REPLY_PREFIX,
  GROUP_COMMAND_PREFIX,
  WhatsAppMode,
  type WhatsAppSettings,
} from './whatsapp-settings.js'

interface Authorization extends WhatsAppSettings {
  ownJid?: string
  ownLid?: string
  resolveLid(jid: string): Promise<string | null>
}

async function phoneJid(
  jid: string | null | undefined,
  alternate: string | null | undefined,
  resolveLid: Authorization['resolveLid'],
): Promise<string | undefined> {
  if (!jid || !/@(s\.whatsapp\.net|lid)$/.test(jid)) {
    return
  }

  const normalized = jidNormalizedUser(jid)

  if (normalized.endsWith('@s.whatsapp.net')) {
    return normalized
  }

  // LID digits are not phone numbers. Only a PN alternate or the session mapping identifies them.
  const resolved = alternate?.endsWith('@s.whatsapp.net')
    ? alternate
    : await resolveLid(normalized)

  if (resolved?.endsWith('@s.whatsapp.net')) {
    return jidNormalizedUser(resolved)
  }
}

async function authorizedSender(
  message: WAMessage,
  options: Authorization,
): Promise<string | undefined> {
  const { key } = message

  if (options.mode === WhatsAppMode.Private) {
    if (key.fromMe || key.participant) {
      return
    }

    return phoneJid(
      key.remoteJid,
      key.remoteJidAlt,
      options.resolveLid,
    )
  }

  if (options.mode === WhatsAppMode.Group && !key.fromMe) {
    return phoneJid(
      key.participant,
      key.participantAlt,
      options.resolveLid,
    )
  }

  if (!key.fromMe || !options.ownJid) {
    return
  }

  const own = await phoneJid(
    options.ownJid,
    undefined,
    options.resolveLid,
  )

  if (options.mode === WhatsAppMode.Group) {
    return own
  }

  if (key.participant) {
    return
  }

  if (
    key.remoteJid &&
    options.ownLid &&
    jidNormalizedUser(key.remoteJid) === jidNormalizedUser(options.ownLid)
  ) {
    return own
  }

  const destination = await phoneJid(
    key.remoteJid,
    key.remoteJidAlt,
    options.resolveLid,
  )

  if (destination === own) {
    return own
  }
}

function groupCommand(
  message: WAMessage,
  text: string,
  options: Authorization,
): string | undefined {
  if (/^!tracker(?:\s|$)/i.test(text)) {
    return text.slice(GROUP_COMMAND_PREFIX.length).trim() || undefined
  }

  const content = normalizeMessageContent(message.message)

  const mentions = content?.extendedTextMessage?.contextInfo?.mentionedJid ?? []

  const identities = [options.ownJid, options.ownLid]
    .filter((jid): jid is string => !!jid)
    .map(jidNormalizedUser)

  const botMentions = mentions.filter((jid) =>
    identities.includes(jidNormalizedUser(jid)))

  if (!botMentions.length) {
    return
  }

  const tokens = new Set(
    botMentions.map((jid) => `@${jidNormalizedUser(jid).split('@')[0]}`),
  )

  return (
    text
      .split(/\s+/)
      .filter((token) => !tokens.has(token))
      .join(' ')
      .trim() || undefined
  )
}

async function authorizeIncoming(
  message: WAMessage,
  options: Authorization,
): Promise<IncomingMessage | undefined> {
  const jid = message.key.remoteJid

  if (!jid || !message.key.id || message.broadcast) {
    return
  }

  if (options.mode === WhatsAppMode.Group) {
    if (!options.groupJid || jid !== options.groupJid) {
      return
    }
  } else if (!/@(s\.whatsapp\.net|lid)$/.test(jid)) {
    return
  }

  const content = normalizeMessageContent(message.message)

  const text = (
    content?.conversation ?? content?.extendedTextMessage?.text
  )?.trim()

  // A durable marker on every reply chunk also blocks echoes after reconnects and restarts.
  if (!text || text.startsWith(BOT_REPLY_PREFIX.trim())) {
    return
  }

  const sender = await authorizedSender(message, options)

  if (
    !sender ||
    !options.authorizedPhones.some(
      (phone) => sender === `${phone}@s.whatsapp.net`,
    )
  ) {
    return
  }

  const command =
    options.mode === WhatsAppMode.Group
      ? groupCommand(
        message,
        text,
        options,
      )
      : text

  if (!command) {
    return
  }

  return {
    id: `${jid}:${sender}:${message.key.id}`,
    replyTo: jid,
    text: command,
  }
}

export { authorizeIncoming }

export type { Authorization }
