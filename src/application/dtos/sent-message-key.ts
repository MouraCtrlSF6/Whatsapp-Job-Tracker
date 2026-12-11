interface SentMessageKey {
  id: string
  remoteJid: string
  fromMe: boolean
  participant?: string
}

export type { SentMessageKey }
