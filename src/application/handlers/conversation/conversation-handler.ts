import {
  ProposalKind,
  ProposalState,
} from '../../../domain/change-proposals/proposal-values.js'
import { BusinessError, InternalError } from '../../../domain/errors.js'
import { ApplicationStatus } from '../../../domain/job-applications/application-status.js'
import type { HistoryStore } from '../../../infrastructure/persistence/sqlite/history-store.js'
import type { ConversationAgent } from '../../../infrastructure/services/openai/conversation-agent.js'
import type { BotReply } from '../../dtos/bot-reply.js'
import { RegistrationAction } from '../../dtos/registration-metadata.js'
import { ConversationCommand } from '../../enums/conversation-command.js'
import { ReplyKind } from '../../enums/reply-kind.js'
import { notice } from '../../mappers/bot-reply-mapper.js'
import type { ToolExecutor } from '../../ports.js'
import type { ICancelProposalHandler } from '../cancel-proposal/icancel-proposal-handler.js'
import type { IConfirmProposalHandler } from '../confirm-proposal/iconfirm-proposal-handler.js'
import type { IDismissProposalHandler } from '../dismiss-proposal/idismiss-proposal-handler.js'
import type { IGetPendingProposalHandler } from '../get-pending-proposal/iget-pending-proposal-handler.js'
import type { IReconcileProposalHandler } from '../reconcile-proposal/ireconcile-proposal-handler.js'
import { COMMAND_HELP } from './commands/command-help.js'
import type { IJobCommands } from './commands/ijob-commands.js'
import { IConversationHandler } from './iconversation-handler.js'

type CommandHandler = (argument: string) => BotReply | Promise<BotReply>

class ConversationHandler extends IConversationHandler {
  constructor(
    private readonly _jobCommands: IJobCommands,
    private readonly _confirmProposalHandler: IConfirmProposalHandler,
    private readonly _reconcileProposalHandler: IReconcileProposalHandler,
    private readonly _cancelProposalHandler: ICancelProposalHandler,
    private readonly _dismissProposalHandler: IDismissProposalHandler,
    private readonly _getPendingProposalHandler: IGetPendingProposalHandler,
    private readonly _conversationAgent: ConversationAgent,
    private readonly _toolExecutor: ToolExecutor,
    private readonly _messageHistory: HistoryStore,
  ) {
    super()
  }

  async handle(text: string): Promise<BotReply> {
    try {
      return await this.runInstructionsInternally(text)
    } catch (error) {
      if (error instanceof InternalError) {
        return this.askAgent(text)
      }

      if (error instanceof BusinessError) {
        return this.fallbackInstructionsToAgent(error, text)
      }

      throw error
    }
  }

  private runInstructionsInternally(text: string): Promise<BotReply> {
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

    return this.commandReply(commandName, handler, argument)
  }

  private fallbackInstructionsToAgent(
    error: BusinessError,
    text: string,
  ): Promise<BotReply> {
    const replyHeader = `${error.message}\n_Comando encaminhado ao agente:_\n`

    return this.askAgent(text).then((agentReply) => {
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
  ): Promise<BotReply> {
    const controls = [
      ConversationCommand.Confirm,
      ConversationCommand.Reconcile,
      ConversationCommand.Cancel,
      ConversationCommand.CancelAlias,
      ConversationCommand.Dismiss,
    ]

    if (!controls.includes(command)) {
      return handler(argument)
    }

    const before = this._getPendingProposalHandler.handle()

    const reply = await handler(argument)

    if (reply.kind === ReplyKind.Committed) {
      return reply
    }

    const pending = this._getPendingProposalHandler.handle()

    if (!pending) {
      return {
        ...reply,
        registration: { action: RegistrationAction.End },
      }
    }

    return before?.kind === ProposalKind.Create
      ? this.registrationReply(reply, pending)
      : reply
  }

  private registrationReply(
    reply: BotReply,
    pending: NonNullable<ReturnType<IGetPendingProposalHandler['handle']>>,
  ): BotReply {
    return {
      ...reply,
      registration: {
        action: RegistrationAction.Continue,
        proposalId: pending.id,
        expiresAt:
          pending.state === ProposalState.Prepared
            ? pending.expiresAt
            : Number.MAX_SAFE_INTEGER,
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

  private apply(externalId: string): Promise<BotReply> {
    return this._jobCommands.setStatus(externalId, ApplicationStatus.Applied)
  }

  private approve(externalId: string): Promise<BotReply> {
    return this._jobCommands.setStatus(externalId, ApplicationStatus.Offered)
  }

  private reject(externalId: string): Promise<BotReply> {
    return this._jobCommands.setStatus(externalId, ApplicationStatus.Rejected)
  }

  private confirm(code: string): BotReply | Promise<BotReply> {
    if (!/^[a-f\d]{6}$/i.test(code)) {
      return notice(
        'Use confirmar seguido do código de seis caracteres da proposta.',
      )
    }

    return this._confirmProposalHandler.handle(code.toUpperCase())
  }

  private dismiss(code: string): BotReply {
    if (!/^[a-f\d]{6}$/i.test(code)) {
      return notice(
        'Use encerrar seguido do código de seis caracteres da pendência.',
      )
    }

    return this._dismissProposalHandler.handle(code.toUpperCase())
  }

  private cancel(argument: string): BotReply | Promise<BotReply> {
    if (argument) {
      return notice('Use cancelar sem argumentos.')
    }

    return this._cancelProposalHandler.handle()
  }

  private reconcile(argument: string): BotReply | Promise<BotReply> {
    if (argument) {
      return notice('Use reconciliar sem argumentos.')
    }

    return this._reconcileProposalHandler.handle()
  }

  private async askAgent(text: string): Promise<BotReply> {
    const pending = this._getPendingProposalHandler.handle()

    if (pending && pending.state !== ProposalState.Prepared) {
      const reply = await this._reconcileProposalHandler.handle()

      return pending.kind === ProposalKind.Create
        ? this.registrationReply(reply, pending)
        : reply
    }

    return this._conversationAgent.answer(
      {
        text,
        history: this._messageHistory.history(),
        pending,
      },
      this._toolExecutor,
    )
  }
}

export { ConversationHandler }
