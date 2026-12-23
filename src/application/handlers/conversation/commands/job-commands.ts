import { BusinessError } from '../../../../domain/errors.js'
import { ApplicationStatus } from '../../../../domain/job-applications/application-status.js'
import type { BotReply } from '../../../dtos/bot-reply.js'
import { TrackedJobRecordDto } from '../../../dtos/tracked-job-record-dto.js'
import { MessageCleanupAction } from '../../../enums/message-cleanup-action.js'
import { ReplyKind } from '../../../enums/reply-kind.js'
import { notice } from '../../../mappers/bot-reply-mapper.js'
import type { ICountJobsHandler } from '../../count-jobs/icount-jobs-handler.js'
import type { IFindJobByExternalIdHandler } from '../../find-job-by-external-id/ifind-job-by-external-id-handler.js'
import { IFindJobByInternalIdHandler } from '../../find-job-by-internal-id-handler/ifind-job-by-internal-id-handler.js'
import type { IListJobsHandler } from '../../list-jobs/ilist-jobs-handler.js'
import type { IPrepareEditProposalHandler } from '../../prepare-edit-proposal/iprepare-edit-proposal-handler.js'
import { IJobCommands } from './ijob-commands.js'

class JobCommands implements IJobCommands {
  constructor(
    private readonly _findJobByInternalIdHandler: IFindJobByInternalIdHandler,
    private readonly _findJobByExternalIdHandler: IFindJobByExternalIdHandler,
    private readonly _listJobsHandler: IListJobsHandler,
    private readonly _countJobsHandler: ICountJobsHandler,
    private readonly _prepareEditProposalHandler: IPrepareEditProposalHandler,
  ) {}

  async verify(id: string): Promise<BotReply> {
    const record = await this.getJobById(id)

    return {
      kind: ReplyKind.Jobs,
      jobs: [record],
      single: true,
    }
  }

  async list(status: string): Promise<BotReply> {
    return {
      kind: ReplyKind.Jobs,
      jobs: await this._listJobsHandler.handle(status),
      single: false,
    }
  }

  async count(status: string): Promise<BotReply> {
    return notice(
      'Vagas encontradas: ' + (await this._countJobsHandler.handle(status)),
    )
  }

  public async setStatus(
    id: string,
    status: ApplicationStatus,
    conversationId: string,
  ): Promise<BotReply> {
    const record = await this.getJobById(id)

    const reply = await this._prepareEditProposalHandler.handle({
      conversationId,
      ref: record.ref,
      job: { status },
    })

    if (reply.kind !== ReplyKind.Proposal) {
      return reply
    }

    return {
      ...reply,
      cleanup: {
        action: MessageCleanupAction.Start,
        proposalId: reply.proposal.id,
        expiresAt: reply.proposal.expiresAt,
      },
    }
  }

  private async getJobById(id: string): Promise<TrackedJobRecordDto> {
    const recordByExternalId = await this._findJobByExternalIdHandler.handle(id)

    const record =
      recordByExternalId ?? (await this._findJobByInternalIdHandler.handle(id))

    if (!record) {
      throw new BusinessError('Nenhuma vaga encontrada com esse ID.')
    }

    return record
  }
}

export { JobCommands }
