import { ValueObject } from '../../primitives/value-object.js'
import { textField } from '../../validation.js'

class ExternalOpportunityId extends ValueObject<readonly [string]> {
  constructor(value = '') {
    super([textField(
      value,
      'externalId',
      200,
      true
    )])
  }

  get value(): string {
    return this.components[0]
  }
}

export { ExternalOpportunityId }
