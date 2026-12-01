import type { Clock } from '../../../shared-kernel/contracts/clock.js'
import type { ChangeProposal } from '../../../domain/change-proposals/change-proposal.js'
import { ProposalState } from '../../../domain/change-proposals/proposal-values.js'
import type { IChangeProposalRepository } from '../../../domain/change-proposals/repositories/ichange-proposal-repository.js'
import { JobApplicationFactory } from '../../../domain/job-applications/factories/job-application-factory.js'
import type { IJobApplicationRepository } from '../../../domain/job-applications/repositories/ijob-application-repository.js'
import type { BotReply } from '../../dtos/bot-reply.js'
import { notice } from '../../mappers/bot-reply-mapper.js'

import { IConfirmProposalHandler } from './iconfirm-proposal-handler.js'
import type { IReconcileProposalHandler } from '../reconcile-proposal/ireconcile-proposal-handler.js'

class ConfirmProposalHandler extends IConfirmProposalHandler {
  constructor(
    private readonly _applicationRepository: IJobApplicationRepository,
    private readonly _changeProposalRepository: IChangeProposalRepository,
    private readonly _clock: Clock,
    private readonly _trackingScope: string,
    private readonly _reconcileProposalHandler: IReconcileProposalHandler,
  ) {
    super()
  }

  async handle(code: string): Promise<BotReply> {
    const proposal = this._changeProposalRepository.pending()

    if (!proposal) {
      return notice('Não há alteração pendente.')
    }

    if (!proposal.matchesCode(code)) {
      return notice(
        'Código diferente da proposta atual. Confira a última proposta.',
      )
    }

    return this.confirmOrReconcile(proposal, code)
  }

  private confirmOrReconcile(
    proposal: ChangeProposal,
    code: string,
  ): Promise<BotReply> {
    if (proposal.state === ProposalState.Prepared) {
      return this.confirmPrepared(proposal, code)
    }

    return this._reconcileProposalHandler.handle()
  }

  private async confirmPrepared(
    proposal: ChangeProposal,
    code: string,
  ): Promise<BotReply> {
    if (proposal.isExpired(this._clock.now())) {
      proposal.expire(this._clock.now())
      this._changeProposalRepository.remove(proposal.id)

      return notice(
        'A proposta expirou. Peça novamente o cadastro ou a edição.',
      )
    }

    if (!(await this.canApply(proposal))) {
      proposal.cancel()
      this._changeProposalRepository.remove(proposal.id)

      return notice(
        'A planilha mudou ou há duplicidade. Nada foi gravado por esta confirmação. Consulte novamente para preparar outra proposta.',
      )
    }

    proposal.begin(code, this._clock.now())

    this._changeProposalRepository.save(proposal)

    await this.apply(proposal)

    return this._reconcileProposalHandler.handle()
  }

  private async canApply(proposal: ChangeProposal): Promise<boolean> {
    if (proposal.scope !== this._trackingScope) {
      return false
    }

    const current = await this._applicationRepository.findById(
      proposal.change.after.id,
    )

    if (
      JSON.stringify(current?.snapshot) !==
      JSON.stringify(proposal.change.before)
    ) {
      return false
    }

    const matches = await this._applicationRepository.findMatching(
      proposal.change.after.opportunity,
    )

    return matches.every((other) => other.id === proposal.change.after.id)
  }

  private async apply(proposal: ChangeProposal): Promise<void> {
    try {
      await this._applicationRepository.save(
        JobApplicationFactory.rehydrate(proposal.change.after),
      )
    } catch {
      proposal.markUncertain()
      this._changeProposalRepository.save(proposal)
    }
  }
}

export { ConfirmProposalHandler }
