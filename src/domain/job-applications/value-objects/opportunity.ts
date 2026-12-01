import { ValueObject } from '../../primitives/value-object.js'
import { BusinessError } from '../../errors.js'
import { enumField, textField } from '../../validation.js'
import { Consultancy, JobRegion } from '../opportunity-values.js'
import { Company } from './company.js'
import { ExternalOpportunityId } from './external-opportunity-id.js'
import { OpportunityLink } from './opportunity-link.js'

interface OpportunitySnapshot {
  readonly externalId: string
  readonly title: string
  readonly region: JobRegion
  readonly company: string
  readonly consultancy: Consultancy
  readonly link: string
}

class Opportunity extends ValueObject<
  readonly [ExternalOpportunityId, string, JobRegion, Company, OpportunityLink]
> {
  constructor(input: OpportunitySnapshot) {
    if (typeof input.externalId !== 'string') {
      throw new BusinessError('Campo inválido ou ausente: externalId.')
    }

    super([
      new ExternalOpportunityId(input.externalId),
      textField(
        input.title,
        'title',
        500
      ),
      enumField(
        input.region,
        'region',
        Object.values(JobRegion)
      ),
      new Company(input.company, input.consultancy),
      new OpportunityLink(input.link),
    ])

    Object.freeze(this)
  }

  get externalId(): ExternalOpportunityId {
    return this.components[0]
  }

  get title(): string {
    return this.components[1]
  }

  get region(): JobRegion {
    return this.components[2]
  }

  get company(): Company {
    return this.components[3]
  }

  get link(): OpportunityLink {
    return this.components[4]
  }

  get snapshot(): OpportunitySnapshot {
    return Object.freeze({
      externalId: this.externalId.value,
      title: this.title,
      region: this.region,
      company: this.company.name,
      consultancy: this.company.consultancy,
      link: this.link.value,
    })
  }
}

export { Opportunity }

export type { OpportunitySnapshot }
