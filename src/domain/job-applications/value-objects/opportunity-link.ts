import { ValueObject } from '../../primitives/value-object.js'
import { httpLink } from '../../validation.js'

class OpportunityLink extends ValueObject<readonly [string]> {
  constructor(value: string) {
    super([httpLink(value)])
  }

  get value(): string {
    return this.components[0]
  }

  get canonical(): string {
    const url = new URL(this.value)

    url.hash = ''

    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_.+|fbclid|gclid)$/i.test(key)) {
        url.searchParams.delete(key)
      }
    }

    url.pathname = url.pathname.replace(/\/+$/, '') || '/'
    url.searchParams.sort()

    return url.toString()
  }
}

export { OpportunityLink }
