import { describe, expect, it, vi } from 'vitest'
import { ProcessMessage } from '../../src/application/process-message.js'
import { TextPresenter } from '../../src/adapters/presentation/text-presenter.js'
import { notice, type IncomingMessage } from '../../src/application/models.js'
import { MemoryState } from '../support/fakes.js'

const message = (id: string, text = 'Olá'): IncomingMessage => ({
  id,
  text,
  replyTo: 'authorized',
})

describe('fila e deduplicação', () => {
  function setup() {
    const state = new MemoryState()

    const conversation = { reply: vi.fn(async (text: string) => notice(text)) }

    const sender = { send: vi.fn(async () => {}) }

    const log = { error: vi.fn() }

    const processor = new ProcessMessage({
      history: state,
      ledger: state,
      conversation,
      presenter: new TextPresenter(),
      sender,
      log,
    })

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
    expect(conversation.reply.mock.calls).toEqual([['Primeira'], ['Segunda']])
    expect(state.history()).toHaveLength(4)
  })

  it('recupera resposta persistida depois de falha no envio', async () => {
    const { sender, processor, conversation } = setup()

    sender.send.mockRejectedValueOnce(new Error('Offline'))
    await processor.enqueue(message('1'))
    await processor.enqueue(message('1'))
    expect(conversation.reply).toHaveBeenCalledTimes(1)
    expect(sender.send).toHaveBeenLastCalledWith('authorized', 'Olá')
  })

  it('não reexecuta pedidos interrompidos por reinício nem revela erros', async () => {
    const { state, processor, conversation, sender } = setup()

    state.claim('interrupted')
    await processor.enqueue(message('interrupted'))
    expect(conversation.reply).not.toHaveBeenCalled()
    conversation.reply.mockRejectedValueOnce(new Error('private=secret'))
    await processor.enqueue(message('new'))
    expect(JSON.stringify(sender.send.mock.calls)).not.toContain('secret')
  })

  it('rejeita mensagem longa antes de chamar o modelo', async () => {
    const { processor, conversation } = setup()

    await processor.enqueue(message('long', 'x'.repeat(8001)))
    expect(conversation.reply).not.toHaveBeenCalled()
  })
})
