enum RegistrationAction {
  Continue = 'continue',
  Start = 'start',
  End = 'end',
}

interface RegistrationMetadata {
  action: RegistrationAction
  proposalId?: string
  expiresAt?: number
}

interface SentMessageKey {
  id: string
  remoteJid: string
  fromMe: boolean
  participant?: string
}

export { RegistrationAction }

export type { RegistrationMetadata, SentMessageKey }
