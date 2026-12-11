import {
  jidNormalizedUser,
  normalizeMessageContent,
  type WAMessage,
} from 'baileys'

import { incomingMessageFromWhatsApp } from './adapters/incoming-message-from-whatsapp.js'

import type { IncomingMessageDto } from '../../../application/dtos/incoming-message-dto.js'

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

function isPhoneJid(jid: string | null | undefined): jid is string {
  return !!jid && jid.endsWith('@s.whatsapp.net')
}

function normalizedPhoneJid(
  jid: string | null | undefined,
): string | undefined {
  if (isPhoneJid(jid)) {
    return jidNormalizedUser(jid)
  }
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

  if (isPhoneJid(normalized)) {
    return normalized
  }

  return resolvePhoneNumber(normalized, alternate, resolveLid)
}

async function resolvePhoneNumber(
  lid: string,
  alternate: string | null | undefined,
  resolveLid: Authorization['resolveLid'],
): Promise<string | undefined> {
  // LID digits are not phone numbers. Only a PN alternate or the session mapping identifies them.
  if (isPhoneJid(alternate)) {
    return jidNormalizedUser(alternate)
  }

  return normalizedPhoneJid(await resolveLid(lid))
}

async function authorizedSender(
  message: WAMessage,
  options: Authorization,
): Promise<string | undefined> {
  if (options.mode === WhatsAppMode.Private) {
    return privateSender(message, options)
  }

  if (options.mode === WhatsAppMode.Group && !message.key.fromMe) {
    return phoneJid(
      message.key.participant,
      message.key.participantAlt,
      options.resolveLid,
    )
  }

  return ownSender(message, options)
}

async function privateSender(
  message: WAMessage,
  options: Authorization,
): Promise<string | undefined> {
  if (message.key.fromMe || message.key.participant) {
    return
  }

  return phoneJid(
    message.key.remoteJid,
    message.key.remoteJidAlt,
    options.resolveLid,
  )
}

async function ownSender(
  message: WAMessage,
  options: Authorization,
): Promise<string | undefined> {
  if (!message.key.fromMe || !options.ownJid) {
    return
  }

  const own = await phoneJid(options.ownJid, undefined, options.resolveLid)

  if (options.mode === WhatsAppMode.Group) {
    return own
  }

  return selfDestination(message, own, options)
}

async function selfDestination(
  message: WAMessage,
  own: string | undefined,
  options: Authorization,
): Promise<string | undefined> {
  if (message.key.participant) {
    return
  }

  if (matchesOwnLid(message.key.remoteJid, options.ownLid)) {
    return own
  }

  const destination = await phoneJid(
    message.key.remoteJid,
    message.key.remoteJidAlt,
    options.resolveLid,
  )

  if (destination === own) {
    return own
  }
}

function matchesOwnLid(
  destination: string | null | undefined,
  ownLid: string | undefined,
): boolean {
  return (
    !!destination &&
    !!ownLid &&
    jidNormalizedUser(destination) === jidNormalizedUser(ownLid)
  )
}

function mentionedBotTokens(
  message: WAMessage,
  options: Authorization,
): Set<string> {
  const content = normalizeMessageContent(message.message)

  const mentions = content?.extendedTextMessage?.contextInfo?.mentionedJid ?? []

  const identities = [options.ownJid, options.ownLid]
    .filter((jid): jid is string => !!jid)
    .map(jidNormalizedUser)

  const botMentions = mentions.filter((jid) =>
    identities.includes(jidNormalizedUser(jid)),
  )

  return new Set(
    botMentions.map((jid) => '@' + jidNormalizedUser(jid).split('@')[0]),
  )
}

function groupCommand(
  message: WAMessage,
  text: string,
  options: Authorization,
): string | undefined {
  if (/^!tracker(?:\s|$)/i.test(text)) {
    return text.slice(GROUP_COMMAND_PREFIX.length).trim()
  }

  const tokens = mentionedBotTokens(message, options)

  if (!tokens.size) {
    return
  }

  return withoutMentionTokens(text, tokens)
}

function withoutMentionTokens(
  text: string,
  tokens: ReadonlySet<string>,
): string | undefined {
  return text
    .split(/\s+/)
    .filter((token) => !tokens.has(token))
    .join(' ')
    .trim()
}

function acceptsDestination(jid: string, options: Authorization): boolean {
  if (options.mode === WhatsAppMode.Group) {
    return !!options.groupJid && jid === options.groupJid
  }

  return /@(s\.whatsapp\.net|lid)$/.test(jid)
}

function acceptsEnvelope(message: WAMessage, options: Authorization): boolean {
  const jid = message.key.remoteJid

  if (!jid || !message.key.id || message.broadcast) {
    return false
  }

  return acceptsDestination(jid, options)
}

function messageText(message: WAMessage): string | undefined {
  const content = normalizeMessageContent(message.message)

  return (content?.conversation ?? content?.extendedTextMessage?.text)?.trim()
}

function acceptsText(text: string | undefined): text is string {
  // A durable marker on every reply chunk also blocks echoes after reconnects and restarts.
  return !!text && !text.startsWith(BOT_REPLY_PREFIX.trim())
}

function isAuthorizedPhone(
  sender: string | undefined,
  options: Authorization,
): sender is string {
  return (
    !!sender &&
    options.authorizedPhones.some(
      (phone) => sender === phone + '@s.whatsapp.net',
    )
  )
}

function commandText(
  message: WAMessage,
  text: string,
  options: Authorization,
): string | undefined {
  if (options.mode === WhatsAppMode.Group) {
    return groupCommand(message, text, options)
  }

  return text
}

function wasBotMentioned(
  message: WAMessage,
  text: string,
  options: Authorization,
): boolean {
  return commandText(message, text, options) !== undefined
}

async function authorizeIncoming(
  message: WAMessage,
  options: Authorization,
): Promise<IncomingMessageDto | undefined> {
  if (!acceptsEnvelope(message, options)) {
    return
  }

  const text = messageText(message)

  if (!acceptsText(text)) {
    return
  }

  if (!wasBotMentioned(
    message,
    text,
    options,
  )) {
    return
  }

  const command = commandText(message, text, options)

  return authorizeText(
    message,
    command || 'Olá',
    options,
  )
}

async function authorizeText(
  message: WAMessage,
  command: string,
  options: Authorization,
): Promise<IncomingMessageDto | undefined> {
  const sender = await authorizedSender(message, options)

  if (!isAuthorizedPhone(sender, options)) {
    return
  }

  return incomingMessageFromWhatsApp(
    message,
    sender,
    command,
  )
}

export { authorizeIncoming }

export type { Authorization }
