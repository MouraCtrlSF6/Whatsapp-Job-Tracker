import { ApplicationStatus } from '../../../../domain/job-applications/application-status.js'
import type { BotReply } from '../../../dtos/bot-reply.js'
import { ReplyKind } from '../../../enums/reply-kind.js'
import { notice } from '../../../mappers/bot-reply-mapper.js'
import type { ICountJobsHandler } from '../../count-jobs/icount-jobs-handler.js'
import type { IFindJobByExternalIdHandler } from '../../find-job-by-external-id/ifind-job-by-external-id-handler.js'
import type { IListJobsHandler } from '../../list-jobs/ilist-jobs-handler.js'
import type { IPrepareEditProposalHandler } from '../../prepare-edit-proposal/iprepare-edit-proposal-handler.js'
import { IJobCommands } from './ijob-commands.js'

class JobCommands implements IJobCommands {
  constructor(
    private readonly _findJobByExternalIdHandler: IFindJobByExternalIdHandler,
    private readonly _listJobsHandler: IListJobsHandler,
    private readonly _countJobsHandler: ICountJobsHandler,
    private readonly _prepareEditProposalHandler: IPrepareEditProposalHandler,
  ) {}

  async verify(externalId: string): Promise<BotReply> {
    const record = await this._findJobByExternalIdHandler.handle(externalId)

    return {
      kind: ReplyKind.Jobs,
      jobs: [record.job],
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

  async setStatus(
    externalId: string,
    status: ApplicationStatus,
  ): Promise<BotReply> {
    const record = await this._findJobByExternalIdHandler.handle(externalId)

    return this._prepareEditProposalHandler.handle({
      ref: record.ref,
      job: {
        ...record.job,
        status,
      },
    })
  }
}

export { JobCommands }
