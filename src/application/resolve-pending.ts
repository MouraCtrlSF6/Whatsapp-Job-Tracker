import { ProposalState } from './enums.js'

import { notice, type BotReply } from './models.js'

import type { ProposalStore, Reconciliation } from './ports.js'

class ResolvePending {
  constructor(
    private dependencies: {
      proposals: ProposalStore
      reconcile: Reconciliation
    },
  ) {}

  async cancel(): Promise<BotReply> {
    const pending = this.dependencies.proposals.pending()

    if (pending && pending.state !== ProposalState.Prepared) {
      return this.cancelUncertain(pending.code)
    }

    this.dependencies.proposals.clear()

    return notice('Proposta cancelada. Nenhuma gravação foi iniciada.')
  }

  dismiss(code: string): BotReply {
    const pending = this.dependencies.proposals.pending()

    if (
      !pending ||
      pending.state === ProposalState.Prepared ||
      pending.code !== code.toUpperCase()
    ) {
      return notice('Não há pendência incerta com esse código.')
    }

    this.dependencies.proposals.clear()

    return notice(
      'Pendência encerrada sem repetir a gravação. O resultado anterior não foi confirmado; confira a planilha antes de outro cadastro.',
    )
  }

  private async cancelUncertain(code: string): Promise<BotReply> {
    const result = await this.dependencies.reconcile.execute()

    if (!this.dependencies.proposals.pending()) {
      return result
    }

    return notice(
      `A gravação continua incerta. Confira a planilha e envie encerrar ${code} para liberar novos pedidos sem repetir a operação.`,
    )
  }
}

export { ResolvePending }
