enum WhatsAppMode {
  Self = 'self',
  Private = 'private',
  Group = 'group',
}

interface WhatsAppSettings {
  mode: WhatsAppMode
  authorizedPhones: string[]
  groupJid?: string
}

const BOT_REPLY_PREFIX = '🤖 *Tracker:*\n\n'

const GROUP_COMMAND_PREFIX = '!tracker'

export { BOT_REPLY_PREFIX, GROUP_COMMAND_PREFIX, WhatsAppMode }

export type { WhatsAppSettings }
