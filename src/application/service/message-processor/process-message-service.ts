import { BusinessError } from '../../../domain/errors.js'
import type { OperationalLogger } from '../../../shared-kernel/contracts/operational-logger.js'
import type { ReplyPresenter } from '../../adapters/presentation/reply-presenter.js'

import type { IncomingMessageDto } from '../../dtos/incoming-message-dto.js'
import { notice } from '../../mappers/bot-reply-mapper.js'

import type { HistoryStore } from '../../../infrastructure/persistence/sqlite/history-store.js'
import type { MessageLedger } from '../../../infrastructure/persistence/sqlite/message-ledger.js'
import type { MessageSender } from '../../../infrastructure/services/whatsapp/message-sender.js'
import type { BotReply } from '../../dtos/bot-reply.js'
import type { IConversationHandler } from '../../handlers/conversation/iconversation-handler.js'
import type { IMessageCleanupService } from '../message-cleanup-service/imessage-cleanup-service.js'
import { IMessageProcessor } from './imessage-processor.js'

class ProcessMessageService extends IMessageProcessor {
  private _processingQueue: Promise<void> = Promise.resolve()

  constructor(
    private readonly _messageHistory: HistoryStore,
    private readonly _messageLedger: MessageLedger,
    private readonly _conversationHandler: IConversationHandler,
    private readonly _replyPresenter: ReplyPresenter,
    private readonly _messageSender: MessageSender,
    private readonly _operationalLogger: OperationalLogger,
    private readonly _messageCleanup?: IMessageCleanupService,
  ) {
    super()
  }

  enqueue(message: IncomingMessageDto): Promise<void> {
    this._processingQueue = this._processingQueue
      .then(() => this.process(message))
      .catch(() => this._operationalLogger.error('message_processing_failed'))

    return this._processingQueue
  }

  drain(): Promise<void> {
    return this._processingQueue
  }

  private async process(message: IncomingMessageDto): Promise<void> {
    const claim = this._messageLedger.claim(message.id)

    if (!claim.fresh) {
      await this.deliver(
        message,
        claim.previous.reply ??
          'Este pedido foi interrompido antes de concluir. Envie reconciliar para conferir uma possível gravação; depois consulte a planilha.',
      )

      return
    }

    const answer = await this.answer(message)

    const reply = this._replyPresenter.present(answer)

    this.prepareCleanup(message.id, answer)

    this._messageHistory.remember(message.text, reply)
    this._messageLedger.complete(message.id, reply)
    await this.deliver(message, reply)
  }

  private prepareCleanup(id: string, reply: BotReply): void {
    try {
      this._messageCleanup?.prepare(id, reply)
    } catch {
      this._operationalLogger.error('message_cleanup_prepare_failed')
    }
  }

  private async deliver(
    message: IncomingMessageDto,
    text: string,
  ): Promise<void> {
    if (!this._messageCleanup) {
      await this._messageSender.send(message.replyTo, text)

      return
    }

    await this._messageSender.send(message.replyTo, text, (key) => {
      if (key.remoteJid === message.replyTo) {
        this._messageCleanup!.record(message.id, key)
      }
    })

    await this.cleanupDelivered(message.id)
  }

  private async cleanupDelivered(id: string): Promise<void> {
    if (!this._messageSender.delete) {
      return
    }

    try {
      await this._messageCleanup?.delivered(id, (key) =>
        this._messageSender.delete!(key),
      )
    } catch {
      this._operationalLogger.error('message_cleanup_failed')
    }
  }

  private async answer({
    text,
    replyTo,
  }: IncomingMessageDto): Promise<BotReply> {
    try {
      const reply =
        text.length > 8000
          ? notice('Mensagem muito longa. Envie até 8.000 caracteres.')
          : await this._conversationHandler.handle({
              text,
              conversationId: replyTo,
            })

      return reply
    } catch (error) {
      this._operationalLogger.error('conversation_failed')

      return notice(
        error instanceof BusinessError
          ? error.message
          : 'Não consegui concluir o pedido. Nenhum sucesso foi confirmado. Tente novamente; se havia uma confirmação, envie reconciliar.',
      )
    }
  }
}

export { ProcessMessageService }
