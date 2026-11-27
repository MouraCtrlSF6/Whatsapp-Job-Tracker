import { ProposalState } from './enums.js'

import type { BotReply } from './models.js'

import type {
  ChangeConfirmation,
  Clock,
  ConversationAgent,
  ConversationInput,
  HistoryStore,
  PendingResolution,
  ProposalStore,
  Reconciliation,
  ToolExecutor,
} from './ports.js'

interface Dependencies {
  state: HistoryStore & ProposalStore
  clock: Clock
  tools: ToolExecutor
  agent: ConversationAgent
  confirm: ChangeConfirmation
  reconcile: Reconciliation
  resolve: PendingResolution
}

class Conversation implements ConversationInput {
  constructor(private dependencies: Dependencies) {}

  async reply(text: string): Promise<BotReply> {
    const command = text.trim()

    const confirmation = /^confirmar\s+([a-f\d]{6})$/i.exec(command)

    if (confirmation) {
      return this.dependencies.confirm.execute(confirmation[1]!.toUpperCase())
    }

    if (/^(cancelar|cancela)$/i.test(command)) {
      return this.dependencies.resolve.cancel()
    }

    if (/^verificar$/i.test(command)) {
      return this.dependencies.reconcile.execute()
    }

    const dismissal = /^encerrar\s+([a-f\d]{6})$/i.exec(command)

    if (dismissal) {
      return this.dependencies.resolve.dismiss(dismissal[1]!.toUpperCase())
    }

    return this.askAgent(text)
  }

  private async askAgent(text: string): Promise<BotReply> {
    const { state, clock, agent, tools, reconcile } = this.dependencies

    const proposal = state.pending()

    if (proposal && proposal.state !== ProposalState.Prepared) {
      return reconcile.execute()
    }

    const pending =
      proposal && proposal.expiresAt > clock.now() ? proposal : undefined

    return agent.answer(
      {
        text,
        history: state.history(),
        pending,
      },
      tools,
    )
  }
}

export { Conversation }
