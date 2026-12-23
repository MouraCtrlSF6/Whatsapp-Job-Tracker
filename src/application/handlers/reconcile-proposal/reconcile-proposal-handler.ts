import type { ProposedChangeSnapshot } from '../../../domain/change-proposals/value-objects/proposed-change.js'
import { ProposalState } from '../../../domain/change-proposals/proposal-values.js'
import type { IChangeProposalRepository } from '../../../domain/change-proposals/repositories/ichange-proposal-repository.js'
import type { IJobApplicationRepository } from '../../../domain/job-applications/repositories/ijob-application-repository.js'
import { toProposalDto } from '../../mappers/proposal-mapper.js'
import { ReplyKind } from '../../enums/reply-kind.js'
import type { BotReply } from '../../dtos/bot-reply.js'
import { notice } from '../../mappers/bot-reply-mapper.js'
import {
  IReconcileProposalHandler,
  type ReconcileProposalInput,
} from './ireconcile-proposal-handler.js'

class ReconcileProposalHandler extends IReconcileProposalHandler {
  constructor(
    private readonly _applicationRepository: IJobApplicationRepository,
    private readonly _changeProposalRepository: IChangeProposalRepository,
    private readonly _trackingScope: string,
  ) {
    super()
  }

  public async handle({
    conversationId,
    proposalId,
  }: ReconcileProposalInput): Promise<BotReply> {
    const candidates = proposalId
      ? [
          await this._changeProposalRepository.findById(
            conversationId,
            proposalId,
          ),
        ]
      : await this._changeProposalRepository.findByConversation(conversationId)

    const pending = candidates.filter(
      (stored) =>
        stored &&
        !stored.proposal.isExpired() &&
        (stored.proposal.state === ProposalState.Applying ||
          stored.proposal.state === ProposalState.Uncertain),
    )

    if (pending.length > 1) {
      return notice(
        'Há mais de uma gravação incerta nesta conversa. Confirme com o código da proposta que quer verificar.',
      )
    }

    const stored = pending[0]
    const proposal = stored?.proposal

    if (!stored || !proposal?.change) {
      return notice('Não há gravação incerta para verificar.')
    }

    if (await this.verified(proposal.scope, proposal.change)) {
      const { next } = toProposalDto(proposal)

      proposal.commit()
      await this._changeProposalRepository.remove(proposal, stored.version)

      return {
        kind: ReplyKind.Committed,
        job: next,
        proposalId: proposal.id,
        proposalKind: proposal.kind,
      }
    }

    if (proposal.state === ProposalState.Applying) {
      proposal.markUncertain()
      await this._changeProposalRepository.save(proposal, stored.version)
    }

    return notice(
      'O resultado da gravação está incerto. Não vou repeti-la automaticamente. Envie reconciliar para consultar novamente, ou confira a planilha antes de cancelar a pendência.',
    )
  }

  private async verified(
    scope: string,
    change: ProposedChangeSnapshot,
  ): Promise<boolean> {
    try {
      if (scope !== this._trackingScope) {
        return false
      }

      const application = await this._applicationRepository.findById(
        change.after.id,
      )

      return (
        JSON.stringify(application?.snapshot) === JSON.stringify(change.after)
      )
    } catch {
      /* A failed read must never clear the durable write intent. */
      return false
    }
  }
}

export { ReconcileProposalHandler }
