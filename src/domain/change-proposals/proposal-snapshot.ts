import { Company } from '../job-applications/value-objects/company.js'
import { OpportunityLink } from '../job-applications/value-objects/opportunity-link.js'
import { ProposalKind, ProposalState } from './proposal-values.js'
import type { ProposalDraftSnapshot } from './value-objects/proposal-draft.js'
import type { IProposalMessageReference } from './value-objects/proposal-messages.js'
import type { ProposedChangeSnapshot } from './value-objects/proposed-change.js'

interface IProposalIdentity {
  readonly id: string
  readonly conversationId: string
  readonly kind: ProposalKind
  readonly scope: string
}

interface IProposalSnapshotBase extends IProposalIdentity {
  readonly expiresAt: number
  readonly messages: readonly IProposalMessageReference[]
}

interface IDraftProposalSnapshot extends IProposalSnapshotBase {
  readonly state: ProposalState.Draft
  readonly draft: ProposalDraftSnapshot
}

interface ICompleteProposalSnapshot extends IProposalSnapshotBase {
  readonly state:
    ProposalState.Prepared | ProposalState.Applying | ProposalState.Uncertain
  readonly code: string
  readonly retiredCodes?: readonly string[]
  readonly change: ProposedChangeSnapshot
}

type ProposalSnapshot = IDraftProposalSnapshot | ICompleteProposalSnapshot

function getProposalApplicationId(
  snapshot: ProposalSnapshot,
): string | undefined {
  return snapshot.state === ProposalState.Draft
    ? snapshot.draft.id
    : snapshot.change.after.id
}

function getProposalOpportunityLink(
  snapshot: ProposalSnapshot,
): string | undefined {
  if (
    snapshot.state !== ProposalState.Draft &&
    snapshot.kind === ProposalKind.Create
  ) {
    return new OpportunityLink(snapshot.change.after.opportunity.link).canonical
  }
}

function getProposalOpportunityReference(
  snapshot: ProposalSnapshot,
): string | undefined {
  if (
    snapshot.state !== ProposalState.Draft &&
    snapshot.kind === ProposalKind.Create
  ) {
    const { externalId, company, consultancy } =
      snapshot.change.after.opportunity

    if (externalId) {
      return JSON.stringify([
        externalId,
        new Company(company, consultancy).normalizedName,
      ])
    }
  }
}

function preservesInProgressProposal(
  current: ProposalSnapshot,
  next: ProposalSnapshot,
): boolean {
  if (
    current.state !== ProposalState.Applying &&
    current.state !== ProposalState.Uncertain
  ) {
    return true
  }

  return (
    (next.state === current.state || next.state === ProposalState.Uncertain) &&
    next.code === current.code &&
    JSON.stringify(next.change) === JSON.stringify(current.change)
  )
}

export {
  getProposalApplicationId,
  getProposalOpportunityLink,
  getProposalOpportunityReference,
  preservesInProgressProposal,
}

export type { IProposalIdentity, ProposalSnapshot }
