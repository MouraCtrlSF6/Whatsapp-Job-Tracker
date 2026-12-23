import { ProposalState } from '../../../domain/change-proposals/proposal-values.js'
import { BusinessError, InternalError } from '../../../domain/errors.js'
import { ApplicationStatus } from '../../../domain/job-applications/application-status.js'
import type { HistoryStore } from '../../../infrastructure/persistence/sqlite/history-store.js'
import type { IConversationAgent } from '../../../infrastructure/services/openai/agents/conversation/iconversation-agent.js'
import type { ProposalDto } from '../../dtos/proposal-dto.js'
import type { BotReply } from '../../dtos/bot-reply.js'
import { MessageCleanupAction } from '../../enums/message-cleanup-action.js'
import { ConversationCommand } from '../../enums/conversation-command.js'
import { ReplyKind } from '../../enums/reply-kind.js'
import { notice } from '../../mappers/bot-reply-mapper.js'
import type { ICancelProposalHandler } from '../cancel-proposal/icancel-proposal-handler.js'
import type { IConfirmProposalHandler } from '../confirm-proposal/iconfirm-proposal-handler.js'
import type { IDismissProposalHandler } from '../dismiss-proposal/idismiss-proposal-handler.js'
import type { IGetPendingProposalHandler } from '../get-pending-proposal/iget-pending-proposal-handler.js'
import type { IReconcileProposalHandler } from '../reconcile-proposal/ireconcile-proposal-handler.js'
import { COMMAND_HELP } from './commands/command-help.js'
import type { IJobCommands } from './commands/ijob-commands.js'
import {
  IConversationHandler,
  type ConversationInput,
} from './iconversation-handler.js'

type CommandHandler = (
  argument: string,
  conversationId: string,
) => BotReply | Promise<BotReply>

class ConversationHandler extends IConversationHandler {
  constructor(
    private readonly _jobCommands: IJobCommands,
    private readonly _confirmProposalHandler: IConfirmProposalHandler,
    private readonly _reconcileProposalHandler: IReconcileProposalHandler,
    private readonly _cancelProposalHandler: ICancelProposalHandler,
    private readonly _dismissProposalHandler: IDismissProposalHandler,
    private readonly _getPendingProposalHandler: IGetPendingProposalHandler,
    private readonly _conversationAgent: IConversationAgent,
    private readonly _messageHistory: HistoryStore,
  ) {
    super()
  }

  public async handle(input: ConversationInput): Promise<BotReply> {
    try {
      return await this.runInstructionsInternally(input)
    } catch (error) {
      if (error instanceof InternalError) {
        return this.askAgent(input)
      }

      if (error instanceof BusinessError) {
        return this.fallbackInstructionsToAgent(error, input)
      }

      throw error
    }
  }

  private runInstructionsInternally({
    text,
    conversationId,
  }: ConversationInput): Promise<BotReply> {
    const [command = '', ...commandArguments] = text.trim().split(/\s+/)

    const argument = commandArguments.join(' ').trim()

    const commandName = command.toLocaleLowerCase(
      'pt-BR',
    ) as ConversationCommand

    const handlers = this.commandHandlers()

    const handler = Object.hasOwn(handlers, commandName)
      ? handlers[commandName]
      : undefined

    if (!handler) {
      throw new InternalError(
        'Nenhum handler definido para a instrução fornecida.',
      )
    }

    return this.commandReply(commandName, handler, argument, conversationId)
  }

  private fallbackInstructionsToAgent(
    error: BusinessError,
    input: ConversationInput,
  ): Promise<BotReply> {
    const replyHeader = `${error.message}\n_Comando encaminhado ao agente:_\n`

    return this.askAgent(input).then((agentReply) => {
      if (agentReply.kind !== ReplyKind.Notice) {
        return agentReply
      }

      return {
        ...agentReply,
        text: replyHeader + agentReply.text,
      }
    })
  }

  private async commandReply(
    command: ConversationCommand,
    handler: CommandHandler,
    argument: string,
    conversationId: string,
  ): Promise<BotReply> {
    const controls = [
      ConversationCommand.Confirm,
      ConversationCommand.Reconcile,
      ConversationCommand.Cancel,
      ConversationCommand.CancelAlias,
      ConversationCommand.Dismiss,
    ]

    if (!controls.includes(command)) {
      return handler(argument, conversationId)
    }

    const reply = await handler(argument, conversationId)

    if (reply.kind === ReplyKind.Committed) {
      return reply
    }

    const pending = await this._getPendingProposalHandler.handle(conversationId)

    if (!pending.length) {
      return {
        ...reply,
        cleanup: { action: MessageCleanupAction.End },
      }
    }

    const selected =
      pending.length === 1
        ? pending[0]
        : pending.find(({ code }) => code === argument.toUpperCase())

    return selected ? this.cleanupReply(reply, selected) : reply
  }

  private cleanupReply(reply: BotReply, pending: ProposalDto): BotReply {
    return {
      ...reply,
      cleanup: {
        action: MessageCleanupAction.Continue,
        proposalId: pending.id,
        expiresAt: pending.expiresAt,
      },
    }
  }

  private commandHandlers(): Partial<
    Record<ConversationCommand, CommandHandler>
  > {
    return {
      [ConversationCommand.Help]: this.help.bind(this),
      [ConversationCommand.HelpAlias]: this.help.bind(this),
      [ConversationCommand.Verify]: this.verify.bind(this),
      [ConversationCommand.List]: this.list.bind(this),
      [ConversationCommand.Count]: this.count.bind(this),
      [ConversationCommand.Apply]: this.apply.bind(this),
      [ConversationCommand.Approve]: this.approve.bind(this),
      [ConversationCommand.Reject]: this.reject.bind(this),
      [ConversationCommand.Confirm]: this.confirm.bind(this),
      [ConversationCommand.Cancel]: this.cancel.bind(this),
      [ConversationCommand.CancelAlias]: this.cancel.bind(this),
      [ConversationCommand.Reconcile]: this.reconcile.bind(this),
      [ConversationCommand.Dismiss]: this.dismiss.bind(this),
    }
  }

  private help(): BotReply {
    return notice(COMMAND_HELP)
  }

  private verify(id: string): Promise<BotReply> {
    return this._jobCommands.verify(id)
  }

  private list(status: string): Promise<BotReply> {
    return this._jobCommands.list(status)
  }

  private count(status: string): Promise<BotReply> {
    return this._jobCommands.count(status)
  }

  private apply(externalId: string, conversationId: string): Promise<BotReply> {
    return this._jobCommands.setStatus(
      externalId,
      ApplicationStatus.Applied,
      conversationId,
    )
  }

  private approve(
    externalId: string,
    conversationId: string,
  ): Promise<BotReply> {
    return this._jobCommands.setStatus(
      externalId,
      ApplicationStatus.Offered,
      conversationId,
    )
  }

  private reject(
    externalId: string,
    conversationId: string,
  ): Promise<BotReply> {
    return this._jobCommands.setStatus(
      externalId,
      ApplicationStatus.Rejected,
      conversationId,
    )
  }

  private confirm(
    code: string,
    conversationId: string,
  ): BotReply | Promise<BotReply> {
    if (!/^[a-f\d]{6}$/i.test(code)) {
      return notice(
        'Use confirmar seguido do código de seis caracteres da proposta.',
      )
    }

    return this._confirmProposalHandler.handle({
      conversationId,
      code: code.toUpperCase(),
    })
  }

  private dismiss(
    code: string,
    conversationId: string,
  ): BotReply | Promise<BotReply> {
    if (!/^[a-f\d]{6}$/i.test(code)) {
      return notice(
        'Use encerrar seguido do código de seis caracteres da pendência.',
      )
    }

    return this._dismissProposalHandler.handle({
      conversationId,
      code: code.toUpperCase(),
    })
  }

  private cancel(
    argument: string,
    conversationId: string,
  ): BotReply | Promise<BotReply> {
    if (argument) {
      return notice('Use cancelar sem argumentos.')
    }

    return this._cancelProposalHandler.handle(conversationId)
  }

  private reconcile(
    argument: string,
    conversationId: string,
  ): BotReply | Promise<BotReply> {
    if (argument) {
      return notice('Use reconciliar sem argumentos.')
    }

    return this._reconcileProposalHandler.handle({ conversationId })
  }

  private async askAgent({
    text,
    conversationId,
  }: ConversationInput): Promise<BotReply> {
    const pending = await this._getPendingProposalHandler.handle(conversationId)

    const inProgress = pending.filter(
      ({ state }) => state !== ProposalState.Prepared,
    )

    if (inProgress.length > 0) {
      const reply = await this._reconcileProposalHandler.handle({
        conversationId,
      })

      return inProgress.length === 1 && reply.kind !== ReplyKind.Committed
        ? this.cleanupReply(reply, inProgress[0]!)
        : reply
    }

    return this._conversationAgent.answer({
      text,
      conversationId,
      history: this._messageHistory.history(),
      pending: pending.length === 1 ? pending[0] : undefined,
    })
  }
}

export { ConversationHandler }
