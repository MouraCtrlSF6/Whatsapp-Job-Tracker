import type { Clock } from '../../../shared-kernel/contracts/clock.js'
import type { IRandomCodeGenerator } from '../../../shared-kernel/contracts/irandom-code-generator.js'
import type { IdGenerator } from '../../../shared-kernel/contracts/id-generator.js'
import { ChangeProposalFactory } from '../../../domain/change-proposals/factories/change-proposal-factory.js'
import {
  ProposalKind,
  ProposalState,
} from '../../../domain/change-proposals/proposal-values.js'
import type { IChangeProposalRepository } from '../../../domain/change-proposals/repositories/ichange-proposal-repository.js'
import type { ProposedChange } from '../../../domain/change-proposals/value-objects/proposed-change.js'
import { JobApplicationFactory } from '../../../domain/job-applications/factories/job-application-factory.js'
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
import { jobSignature } from '../../mappers/job-signature-mapper.js'
import { toTrackedJobDto } from '../../mappers/tracked-job-mapper.js'
import type { TrackedJobDto } from '../../dtos/tracked-job-dto.js'
import type { BotReply } from '../../dtos/bot-reply.js'
import type { TrackedJobRecordDto } from '../../dtos/tracked-job-record-dto.js'

import { IPrepareEditProposalHandler } from './iprepare-edit-proposal-handler.js'
import type { IReadJobsHandler } from '../read-jobs/iread-jobs-handler.js'
import type { IFindJobByRefHandler } from '../find-job-by-ref/ifind-job-by-ref-handler.js'

class PrepareEditProposalHandler extends IPrepareEditProposalHandler {
  constructor(
    private readonly _applicationRepository: IJobApplicationRepository,
    private readonly _changeProposalRepository: IChangeProposalRepository,
    private readonly _clock: Clock,
    private readonly _confirmationCodeGenerator: IRandomCodeGenerator,
    private readonly _aggregateIdGenerator: IdGenerator,
    private readonly _trackingScope: string,
    private readonly _readJobsHandler: IReadJobsHandler,
    private readonly _findJobByRefHandler: IFindJobByRefHandler,
  ) {
    super()
  }

  async handle(request: {
    ref: string;
    job: unknown
  }): Promise<BotReply> {
    this.ensureCanPrepare()

    const input = objectInput(request.job, JOB_FIELDS)

    const record = await this._findJobByRefHandler.handle(request.ref)

    const updated = toProposedChange(input, record.applicationId)

    this.ensureChanged(record, updated)
    await this.ensureUnique(updated.after)

    return this.propose(this.editChanges(record, updated), ProposalKind.Edit)
  }

  private ensureCanPrepare(): void {
    const proposal = this._changeProposalRepository.pending()

    if (proposal && proposal.state !== ProposalState.Prepared) {
      throw new BusinessError(
        'Há uma gravação de resultado incerto. Envie reconciliar antes de outro pedido.',
      )
    }
  }

  private ensureChanged(
    record: TrackedJobRecordDto,
    updated: ProposedChange,
  ): void {
    if (jobSignature(toTrackedJobDto(updated.after)) === record.ref) {
      throw new BusinessError('Os dados já estão assim.')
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

  private propose(change: ProposedChange, kind: ProposalKind): BotReply {
    const proposal = ChangeProposalFactory.create(
      {
        id: this._aggregateIdGenerator.next(),
        code: this._confirmationCodeGenerator.next(),
        scope: this._trackingScope,
        kind,
        change,
      },
      this._clock.now(),
    )

    this._changeProposalRepository.save(proposal)

    return {
      kind: ReplyKind.Proposal,
      proposal: toProposalDto(proposal),
    }
  }

  private editChanges(
    record: TrackedJobRecordDto,
    updated: ProposedChange,
  ): ProposedChange {
    const previous = toProposedChange({ ...record.job }, record.applicationId)

    const application = JobApplicationFactory.rehydrate(previous.after)

    application.revise(updated.after.status, updated.after.opportunity)

    return {
      before: previous.after,
      after: application.snapshot,
    }
  }
}

export { PrepareEditProposalHandler }
