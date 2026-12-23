import { describe, expect, it, vi } from 'vitest'
import { ProcessMessageService } from '../../../src/application/service/message-processor/process-message-service.js'
import { TextPresenter } from '../../../src/application/adapters/presentation/text-presenter.js'
import { notice } from '../../../src/application/mappers/bot-reply-mapper.js'
import type { IncomingMessageDto } from '../../../src/application/dtos/incoming-message-dto.js'
import type { ConversationInput } from '../../../src/application/handlers/conversation/iconversation-handler.js'
import { MemoryState } from '../../support/fakes.js'

const message = (id: string, text = 'Olá'): IncomingMessageDto => ({
  id,
  text,
  replyTo: 'authorized',
})

describe('fila e deduplicação', () => {
  function setup() {
    const state = new MemoryState()

    const conversation = {
      handle: vi.fn(async ({ text }: ConversationInput) => notice(text)),
    }

    const sender = { send: vi.fn(async () => {}) }

    const log = { error: vi.fn() }

    const processor = new ProcessMessageService(
      state,
      state,
      conversation,
      new TextPresenter(),
      sender,
      log,
    )

    return {
      state,
      conversation,
      sender,
      log,
      processor,
    }
  }

  it('processa em sequência e não repete chamadas ou operações', async () => {
    const { processor, conversation, state } = setup()

    await Promise.all([
      processor.enqueue(message('1', 'Primeira')),
      processor.enqueue(message('2', 'Segunda')),
      processor.enqueue(message('1', 'Primeira')),
    ])
    expect(conversation.handle.mock.calls).toEqual([
      [{ text: 'Primeira', conversationId: 'authorized' }],
      [{ text: 'Segunda', conversationId: 'authorized' }],
    ])
    expect(state.history()).toHaveLength(4)
  })

  it('aguarda o processamento pendente ao drenar a fila', async () => {
    const { processor, conversation, sender } = setup()

    let release!: () => void

    const gate = new Promise<void>((resolve) => {
      release = resolve
    })

    conversation.handle.mockImplementationOnce(async () => {
      await gate

      return notice('Pronto')
    })

    const queued = processor.enqueue(message('pending'))

    const drained = processor.drain()

    expect(drained).toBe(queued)
    expect(sender.send).not.toHaveBeenCalled()

    release()
    await drained

    expect(sender.send).toHaveBeenCalledWith('authorized', 'Pronto')
  })

  it('recupera resposta persistida depois de falha no envio', async () => {
    const { sender, processor, conversation } = setup()

    sender.send.mockRejectedValueOnce(new Error('Offline'))
    await processor.enqueue(message('1'))
    await processor.enqueue(message('1'))
    expect(conversation.handle).toHaveBeenCalledTimes(1)
    expect(sender.send).toHaveBeenLastCalledWith('authorized', 'Olá')
  })

  it('não reexecuta pedidos interrompidos por reinício nem revela erros', async () => {
    const { state, processor, conversation, sender } = setup()

    state.claim('interrupted')
    await processor.enqueue(message('interrupted'))
    expect(conversation.handle).not.toHaveBeenCalled()
    conversation.handle.mockRejectedValueOnce(new Error('private=secret'))
    await processor.enqueue(message('new'))
    expect(JSON.stringify(sender.send.mock.calls)).not.toContain('secret')
  })

  it('rejeita mensagem longa antes de chamar o modelo', async () => {
    const { processor, conversation } = setup()

    await processor.enqueue(message('long', 'x'.repeat(8001)))
    expect(conversation.handle).not.toHaveBeenCalled()
  })
})
