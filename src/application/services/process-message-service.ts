import type { OperationalLogger } from '../../shared-kernel/contracts/operational-logger.js'
import { BusinessError } from '../../domain/errors.js'
import type { ReplyPresenter } from '../adapters/presentation/reply-presenter.js'

import type { IncomingMessageDto } from '../dtos/incoming-message-dto.js'
import { notice } from '../mappers/bot-reply-mapper.js'

import type { HistoryStore } from '../../infrastructure/persistence/sqlite/history-store.js'
import type { IConversationHandler } from '../ports.js'
import type { MessageLedger } from '../../infrastructure/persistence/sqlite/message-ledger.js'
import type { MessageSender } from '../../infrastructure/services/whatsapp/message-sender.js'
import { IMessageProcessor } from './imessage-processor.js'

class ProcessMessageService extends IMessageProcessor {
  private _processingQueue: Promise<void> = Promise.resolve()

  constructor(
    private readonly _messageHistory: HistoryStore,
    private readonly _messageLedger: MessageLedger,
    private readonly _conversation: IConversationHandler,
    private readonly _replyPresenter: ReplyPresenter,
    private readonly _messageSender: MessageSender,
    private readonly _operationalLogger: OperationalLogger,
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
      await this._messageSender.send(
        message.replyTo,
        claim.previous.reply ??
          'Este pedido foi interrompido antes de concluir. Envie reconciliar para conferir uma possível gravação; depois consulte a planilha.',
      )

      return
    }

    const reply = await this.answer(message.text)

    this._messageHistory.remember(message.text, reply)
    this._messageLedger.complete(message.id, reply)
    await this._messageSender.send(message.replyTo, reply)
  }

  private async answer(text: string): Promise<string> {
    try {
      const reply =
        text.length > 8000
          ? notice('Mensagem muito longa. Envie até 8.000 caracteres.')
          : await this._conversation.handle(text)

      return this._replyPresenter.present(reply)
    } catch (error) {
      this._operationalLogger.error('conversation_failed')

      return error instanceof BusinessError
        ? error.message
        : 'Não consegui concluir o pedido. Nenhum sucesso foi confirmado. Tente novamente; se havia uma confirmação, envie reconciliar.'
    }
  }
}

export { ProcessMessageService }
