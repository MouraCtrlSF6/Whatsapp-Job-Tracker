import { ConversationCommand, ProposalState } from './enums.js'

import { ApplicationStatus } from '../domain/job.js'

import { notice } from './models.js'

import { COMMAND_HELP } from './command-help.js'

import type { BotReply } from './models.js'

import type {
  ChangeConfirmation,
  Clock,
  ConversationAgent,
  ConversationInput,
  DirectJobCommands,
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
  commands: DirectJobCommands
}

class Conversation implements ConversationInput {
  constructor(private dependencies: Dependencies) {}

  async reply(text: string): Promise<BotReply> {
    const [command = '', ...argumentsValue] = text.trim().split(/\s+/)

    const argument = argumentsValue.join(' ').trim()

    switch (command.toLocaleLowerCase('pt-BR')) {
      case ConversationCommand.Help:
      case ConversationCommand.HelpAlias:
        return notice(COMMAND_HELP)
      case ConversationCommand.Verify:
        return this.dependencies.commands.verify(argument)
      case ConversationCommand.List:
        return this.dependencies.commands.list(argument)
      case ConversationCommand.Count:
        return this.dependencies.commands.count(argument)
      case ConversationCommand.Apply:
        return this.dependencies.commands.setStatus(
          argument,
          ApplicationStatus.Applied,
        )
      case ConversationCommand.Approve:
        return this.dependencies.commands.setStatus(
          argument,
          ApplicationStatus.Offered,
        )
      case ConversationCommand.Reject:
        return this.dependencies.commands.setStatus(
          argument,
          ApplicationStatus.Rejected,
        )
      case ConversationCommand.Confirm:
        return /^[a-f\d]{6}$/i.test(argument)
          ? this.dependencies.confirm.execute(argument.toUpperCase())
          : notice(
            'Use confirmar seguido do código de seis caracteres da proposta.',
          )
      case ConversationCommand.Cancel:
      case ConversationCommand.CancelAlias:
        return argument
          ? notice('Use cancelar sem argumentos.')
          : this.dependencies.resolve.cancel()
      case ConversationCommand.Reconcile:
        return argument
          ? notice('Use reconciliar sem argumentos.')
          : this.dependencies.reconcile.execute()
      case ConversationCommand.Dismiss:
        return /^[a-f\d]{6}$/i.test(argument)
          ? this.dependencies.resolve.dismiss(argument.toUpperCase())
          : notice(
            'Use encerrar seguido do código de seis caracteres da pendência.',
          )
      default:
        return this.askAgent(text)
    }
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
