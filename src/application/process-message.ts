import { BusinessError } from '../domain/errors.js'

import { notice, type IncomingMessage } from './models.js'

import type {
  ConversationInput,
  HistoryStore,
  MessageLedger,
  MessageSender,
  OperationalLogger,
  ReplyPresenter,
} from './ports.js'

interface Dependencies {
  history: HistoryStore
  ledger: MessageLedger
  conversation: ConversationInput
  presenter: ReplyPresenter
  sender: MessageSender
  log: OperationalLogger
}

class ProcessMessage {
  private queue: Promise<void> = Promise.resolve()

  constructor(private dependencies: Dependencies) {}

  enqueue(message: IncomingMessage): Promise<void> {
    this.queue = this.queue
      .then(() => this.process(message))
      .catch(() => this.dependencies.log.error('message_processing_failed'))

    return this.queue
  }

  drain(): Promise<void> {
    return this.queue
  }

  private async process(message: IncomingMessage): Promise<void> {
    const { ledger, sender, history } = this.dependencies

    const claim = ledger.claim(message.id)

    if (!claim.fresh) {
      await sender.send(
        message.replyTo,
        claim.previous.reply ??
          'Este pedido foi interrompido antes de concluir. Envie reconciliar para conferir uma possível gravação; depois consulte a planilha.',
      )

      return
    }

    const reply = await this.answer(message.text)

    history.remember(message.text, reply)
    ledger.complete(message.id, reply)
    await sender.send(message.replyTo, reply)
  }

  private async answer(text: string): Promise<string> {
    const { conversation, presenter, log } = this.dependencies

    try {
      const reply =
        text.length > 8000
          ? notice('Mensagem muito longa. Envie até 8.000 caracteres.')
          : await conversation.reply(text)

      return presenter.present(reply)
    } catch (error) {
      log.error('conversation_failed')

      return error instanceof BusinessError
        ? error.message
        : 'Não consegui concluir o pedido. Nenhum sucesso foi confirmado. Tente novamente; se havia uma confirmação, envie reconciliar.'
    }
  }
}

export { ProcessMessage }
