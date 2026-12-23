import type { ChangeProposal } from '../../../domain/change-proposals/change-proposal.js'
import { ProposalState } from '../../../domain/change-proposals/proposal-values.js'
import type { IChangeProposalRepository } from '../../../domain/change-proposals/repositories/ichange-proposal-repository.js'
import { JobApplicationFactory } from '../../../domain/job-applications/factories/job-application-factory.js'
import type { IJobApplicationRepository } from '../../../domain/job-applications/repositories/ijob-application-repository.js'
import type { ProposedChangeSnapshot } from '../../../domain/change-proposals/value-objects/proposed-change.js'
import type { ProposalCodeInput } from '../../dtos/proposal-code-input.js'
import type { BotReply } from '../../dtos/bot-reply.js'
import { notice } from '../../mappers/bot-reply-mapper.js'

import { IConfirmProposalHandler } from './iconfirm-proposal-handler.js'
import type { IReconcileProposalHandler } from '../reconcile-proposal/ireconcile-proposal-handler.js'

class ConfirmProposalHandler extends IConfirmProposalHandler {
  constructor(
    private readonly _applicationRepository: IJobApplicationRepository,
    private readonly _changeProposalRepository: IChangeProposalRepository,
    private readonly _trackingScope: string,
    private readonly _reconcileProposalHandler: IReconcileProposalHandler,
  ) {
    super()
  }

  public async handle({
    conversationId,
    code,
  }: ProposalCodeInput): Promise<BotReply> {
    const stored = await this._changeProposalRepository.findByCode(
      conversationId,
      code,
    )

    if (!stored) {
      return notice('Código inválido ou expirado para esta conversa.')
    }

    const { proposal, version } = stored
    const change = proposal.change

    if (proposal.isExpired()) {
      if (proposal.state === ProposalState.Prepared) {
        proposal.expire()
        await this._changeProposalRepository.remove(proposal, version)
      }

      return notice(
        'A proposta expirou. Peça novamente o cadastro ou a edição.',
      )
    }

    if (!change) {
      return notice('Não há alteração pendente.')
    }

    if (
      proposal.state === ProposalState.Applying ||
      proposal.state === ProposalState.Uncertain
    ) {
      return this._reconcileProposalHandler.handle({
        conversationId,
        proposalId: proposal.id,
      })
    }

    if (!(await this.canApply(proposal, change))) {
      proposal.cancel()
      await this._changeProposalRepository.remove(proposal, version)

      return notice(
        'A planilha mudou ou há duplicidade. Nada foi gravado por esta confirmação. Consulte novamente para preparar outra proposta.',
      )
    }

    proposal.begin(code)
    await this._changeProposalRepository.save(proposal, version)

    try {
      await this._applicationRepository.save(
        JobApplicationFactory.rehydrate(change.after),
      )
    } catch {
      // Verify the result even when the write fails with an unknown outcome.
    }

    return this._reconcileProposalHandler.handle({
      conversationId,
      proposalId: proposal.id,
    })
  }

  private async canApply(
    proposal: ChangeProposal,
    change: ProposedChangeSnapshot,
  ): Promise<boolean> {
    if (proposal.scope !== this._trackingScope) {
      return false
    }

    const current = await this._applicationRepository.findById(change.after.id)

    if (JSON.stringify(current?.snapshot) !== JSON.stringify(change.before)) {
      return false
    }

    const matches = await this._applicationRepository.findMatching(
      change.after.opportunity,
    )

    return matches.every((other) => other.id === change.after.id)
  }
}

export { ConfirmProposalHandler }
