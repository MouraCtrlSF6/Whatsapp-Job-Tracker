import type { IRandomCodeGenerator } from '../../../shared-kernel/contracts/irandom-code-generator.js'
import type { IdGenerator } from '../../../shared-kernel/contracts/id-generator.js'
import { equivalentOpportunity } from '../../../domain/job-applications/opportunity-equivalence.js'
import {
  addPreparedProposal,
  revisePreparedProposal,
} from '../../service/prepared-proposals.js'
import {
  ProposalKind,
  ProposalState,
} from '../../../domain/change-proposals/proposal-values.js'
import type { IChangeProposalRepository } from '../../../domain/change-proposals/repositories/ichange-proposal-repository.js'
import { BusinessError } from '../../../domain/errors.js'

import type { ApplicationSnapshot } from '../../../domain/job-applications/job-application.js'
import type { IJobApplicationRepository } from '../../../domain/job-applications/repositories/ijob-application-repository.js'

import { objectInput } from '../../../domain/validation.js'
import {
  toProposalDto,
  toProposedChange,
} from '../../mappers/proposal-mapper.js'
import { ReplyKind } from '../../enums/reply-kind.js'
import { JOB_FIELDS } from '../../../shared-kernel/constants/job-constants.js'
import type { TrackedJobDto } from '../../dtos/tracked-job-dto.js'
import type { BotReply } from '../../dtos/bot-reply.js'

import {
  IPrepareCreateProposalHandler,
  type PrepareCreateProposalInput,
} from './iprepare-create-proposal-handler.js'
import type { IReadJobsHandler } from '../read-jobs/iread-jobs-handler.js'

class PrepareCreateProposalHandler extends IPrepareCreateProposalHandler {
  constructor(
    private readonly _applicationRepository: IJobApplicationRepository,
    private readonly _changeProposalRepository: IChangeProposalRepository,
    private readonly _confirmationCodeGenerator: IRandomCodeGenerator,
    private readonly _aggregateIdGenerator: IdGenerator,
    private readonly _trackingScope: string,
    private readonly _readJobsHandler: IReadJobsHandler,
  ) {
    super()
  }

  public async handle({
    conversationId,
    job,
  }: PrepareCreateProposalInput): Promise<BotReply> {
    const request = objectInput(job, JOB_FIELDS)
    const change = toProposedChange(request, this._aggregateIdGenerator.next())

    const pending =
      await this._changeProposalRepository.findByConversation(conversationId)

    const matching = pending.filter(
      ({ proposal }) =>
        proposal.kind === ProposalKind.Create &&
        !proposal.isExpired() &&
        proposal.change &&
        equivalentOpportunity(
          proposal.change.after.opportunity,
          change.after.opportunity,
        ),
    )

    if (
      matching.some(({ proposal }) => proposal.state !== ProposalState.Prepared)
    ) {
      throw new BusinessError(
        'Há uma gravação de resultado incerto para esta vaga. Envie reconciliar antes de outro pedido.',
      )
    }

    if (matching.length > 1) {
      throw new BusinessError(
        'Mais de uma proposta corresponde à vaga. Não foi possível identificar a correção.',
      )
    }

    const existing = matching[0]

    await this.ensureUnique(change.after)

    const proposal = existing
      ? await revisePreparedProposal(
          this._changeProposalRepository,
          this._confirmationCodeGenerator,
          existing,
          { ...change.after, id: existing.proposal.change!.after.id },
        )
      : await addPreparedProposal(
          this._changeProposalRepository,
          this._confirmationCodeGenerator,
          {
            id: this._aggregateIdGenerator.next(),
            conversationId,
            scope: this._trackingScope,
            kind: ProposalKind.Create,
            change,
          },
        )

    return {
      kind: ReplyKind.Proposal,
      proposal: toProposalDto(proposal),
    }
  }

  private async ensureUnique(opportunity: ApplicationSnapshot): Promise<void> {
    const matches = await this._applicationRepository.findMatching(
      opportunity.opportunity,
    )

    const duplicates = matches.filter((other) => other.id !== opportunity.id)

    if (duplicates.length === 0) {
      return
    }

    const existing = await this.existingJobs(
      duplicates.map((opportunity) => opportunity.id),
    )

    throw new BusinessError(
      'Vaga já cadastrada. Apresente os registros existentes e ofereça uma edição.',
      { existing },
    )
  }

  private async existingJobs(
    applicationIds: readonly string[],
  ): Promise<TrackedJobDto[]> {
    const records = (await this._readJobsHandler.handle()).records

    return records
      .filter((record) => applicationIds.includes(record.applicationId))
      .map((record) => record.job)
  }
}

export { PrepareCreateProposalHandler }
