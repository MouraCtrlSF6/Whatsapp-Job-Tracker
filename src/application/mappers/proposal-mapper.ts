import type { ProposedChange } from '../../domain/change-proposals/value-objects/proposed-change.js'
import { ApplicationStatus } from '../../domain/job-applications/application-status.js'
import { JobApplicationFactory } from '../../domain/job-applications/factories/job-application-factory.js'
import { ExternalOpportunityId } from '../../domain/job-applications/value-objects/external-opportunity-id.js'
import {
  Consultancy,
  JobRegion,
} from '../../domain/job-applications/opportunity-values.js'
import type { ChangeProposal } from '../../domain/change-proposals/change-proposal.js'
import { ProposalKind } from '../../domain/change-proposals/proposal-values.js'
import { ProposalDto } from '../dtos/proposal-dto.js'
import { TrackedJobRecordDto } from '../dtos/tracked-job-record-dto.js'
import { jobSignature } from './job-signature-mapper.js'
import { toTrackedJobDto } from './tracked-job-mapper.js'

function previousRecord(
  proposal: ChangeProposal,
): TrackedJobRecordDto | undefined {
  if (proposal.kind !== ProposalKind.Edit) {
    return undefined
  }

  const job = toTrackedJobDto(proposal.change.before!)

  return new TrackedJobRecordDto(
    job,
    jobSignature(job),
    proposal.change.after.id,
  )
}

function toProposalDto(proposal: ChangeProposal): ProposalDto {
  return new ProposalDto(
    proposal.code,
    proposal.kind,
    proposal.scope,
    toTrackedJobDto(proposal.change.after),
    previousRecord(proposal),
    proposal.state,
    proposal.expiresAt,
    proposal.id,
  )
}

function toProposedChange(
  input: Record<string, unknown>,
  applicationId: string,
): ProposedChange {
  const application = JobApplicationFactory.create(applicationId, {
    externalId: new ExternalOpportunityId(input.id as string | undefined).value,
    title: input.title as string,
    region: input.region as JobRegion,
    company: input.company as string,
    consultancy: input.consultancy as Consultancy,
    link: input.link as string,
  })

  if (input.status !== undefined && input.status !== null) {
    application.changeStatus(input.status as ApplicationStatus)
  }

  return { after: application.snapshot }
}

export { toProposalDto, toProposedChange }
