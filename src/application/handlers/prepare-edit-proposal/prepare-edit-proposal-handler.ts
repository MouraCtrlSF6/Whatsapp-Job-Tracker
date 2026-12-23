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
import type { IdGenerator } from '../../../shared-kernel/contracts/id-generator.js'
import type { IRandomCodeGenerator } from '../../../shared-kernel/contracts/irandom-code-generator.js'

import type { ApplicationSnapshot } from '../../../domain/job-applications/job-application.js'
import type { IJobApplicationRepository } from '../../../domain/job-applications/repositories/ijob-application-repository.js'

import { objectInput } from '../../../domain/validation.js'
import { JOB_FIELDS } from '../../../shared-kernel/constants/job-constants.js'
import type { BotReply } from '../../dtos/bot-reply.js'
import type { TrackedJobDto } from '../../dtos/tracked-job-dto.js'
import type { TrackedJobRecordDto } from '../../dtos/tracked-job-record-dto.js'
import { ReplyKind } from '../../enums/reply-kind.js'
import { jobSignature } from '../../mappers/job-signature-mapper.js'
import {
  toProposalDto,
  toProposedChange,
} from '../../mappers/proposal-mapper.js'
import { toTrackedJobDto } from '../../mappers/tracked-job-mapper.js'

import type { IFindJobByRefHandler } from '../find-job-by-ref/ifind-job-by-ref-handler.js'
import type { IReadJobsHandler } from '../read-jobs/iread-jobs-handler.js'
import {
  IPrepareEditProposalHandler,
  type PrepareEditProposalInput,
} from './iprepare-edit-proposal-handler.js'

class PrepareEditProposalHandler extends IPrepareEditProposalHandler {
  constructor(
    private readonly _applicationRepository: IJobApplicationRepository,
    private readonly _changeProposalRepository: IChangeProposalRepository,
    private readonly _confirmationCodeGenerator: IRandomCodeGenerator,
    private readonly _aggregateIdGenerator: IdGenerator,
    private readonly _trackingScope: string,
    private readonly _readJobsHandler: IReadJobsHandler,
    private readonly _findJobByRefHandler: IFindJobByRefHandler,
  ) {
    super()
  }

  public async handle({
    conversationId,
    ref,
    job,
  }: PrepareEditProposalInput): Promise<BotReply> {
    const input = objectInput(job, JOB_FIELDS)
    const record = await this._findJobByRefHandler.handle(ref)

    const stored = await this._changeProposalRepository.findByApplicationId(
      conversationId,
      record.applicationId,
    )

    if (
      stored &&
      !stored.proposal.isExpired() &&
      stored.proposal.state !== ProposalState.Prepared
    ) {
      throw new BusinessError(
        'Já existe uma proposta em andamento para esta vaga. Envie reconciliar antes de outro pedido.',
      )
    }

    const previous = stored && !stored.proposal.isExpired() ? stored : undefined
    const pendingChange = previous?.proposal.change
    const base = pendingChange
      ? toTrackedJobDto(pendingChange.after)
      : record.job
    const updates =
      pendingChange && JOB_FIELDS.every((field) => Object.hasOwn(input, field))
        ? Object.fromEntries(
            JOB_FIELDS.filter(
              (field) => input[field] !== record.job[field],
            ).map((field) => [field, input[field]]),
          )
        : input

    const { after } = toProposedChange(
      { ...base, ...updates },
      record.applicationId,
    )

    if (jobSignature(toTrackedJobDto(after)) === jobSignature(base)) {
      throw new BusinessError('Os dados já estão assim.')
    }

    await this.ensureUnique(after)

    const proposal = previous
      ? await revisePreparedProposal(
          this._changeProposalRepository,
          this._confirmationCodeGenerator,
          previous,
          after,
        )
      : await addPreparedProposal(
          this._changeProposalRepository,
          this._confirmationCodeGenerator,
          {
            id: this._aggregateIdGenerator.next(),
            conversationId,
            scope: this._trackingScope,
            kind: ProposalKind.Edit,
            change: {
              before: this.currentSnapshot(record),
              after,
            },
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

  private currentSnapshot(record: TrackedJobRecordDto): ApplicationSnapshot {
    return toProposedChange({ ...record.job }, record.applicationId).after
  }
}

export { PrepareEditProposalHandler }
