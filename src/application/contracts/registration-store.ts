import type { SentMessageKey } from '../dtos/registration-metadata.js'

interface RegistrationFlow {
  id: string
  proposalId?: string
  expiresAt: number
}

interface RegistrationDelivery {
  flowId: string
  final: boolean
}

abstract class RegistrationStore {
  abstract active(): RegistrationFlow | undefined
  abstract activate(flow: RegistrationFlow): void
  abstract abandon(): void
  abstract prepareDelivery(id: string, delivery: RegistrationDelivery): void
  abstract delivery(id: string): RegistrationDelivery | undefined
  abstract record(id: string, key: SentMessageKey): void
  abstract claimCleanup(id: string): SentMessageKey[]
}

export { RegistrationStore }

export type { RegistrationFlow, RegistrationDelivery }
