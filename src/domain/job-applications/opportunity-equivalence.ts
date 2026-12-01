import { Company } from './value-objects/company.js'
import type { OpportunitySnapshot } from './value-objects/opportunity.js'
import { OpportunityLink } from './value-objects/opportunity-link.js'

function equivalentOpportunity(
  first: OpportunitySnapshot,
  second: OpportunitySnapshot,
): boolean {
  if (
    new OpportunityLink(first.link).canonical ===
    new OpportunityLink(second.link).canonical
  ) {
    return true
  }

  return (
    first.externalId !== '' &&
    first.externalId === second.externalId &&
    new Company(first.company, first.consultancy).normalizedName ===
      new Company(second.company, second.consultancy).normalizedName
  )
}

export { equivalentOpportunity }
