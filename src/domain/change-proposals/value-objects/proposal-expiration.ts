import { BusinessError } from '../../errors.js'
import { ValueObject } from '../../primitives/value-object.js'

const PROPOSAL_DURATION_SECONDS = 15 * 60

class ProposalExpiration extends ValueObject<readonly [number]> {
  public constructor(expiresAt: number) {
    if (!Number.isSafeInteger(expiresAt) || expiresAt <= 0) {
      throw new BusinessError('Expiração de proposta inválida.')
    }

    super([expiresAt])
    Object.freeze(this)
  }

  public static start(): ProposalExpiration {
    return new ProposalExpiration(Date.now() + PROPOSAL_DURATION_SECONDS * 1000)
  }

  public get expiresAt(): number {
    return this.components[0]
  }

  public isExpired(): boolean {
    return this.expiresAt <= Date.now()
  }
}

export { ProposalExpiration, PROPOSAL_DURATION_SECONDS }
