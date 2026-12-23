import { describe, expect, it } from 'vitest'
import { ProposalMessages } from '../../../../src/domain/change-proposals/value-objects/proposal-messages.js'

describe('ProposalMessages', () => {
  it('deduplica a chave da conversa sem conservar texto ou aceitar outra conversa', () => {
    const reference = {
      id: 'message',
      conversationId: '555000@g.us',
      participant: '123@s.whatsapp.net',
      text: 'Mensagem descartada',
    }
    const messages = new ProposalMessages(reference.conversationId, []).add(
      reference.conversationId,
      reference,
    )
    const duplicate = messages.add(reference.conversationId, reference)

    expect(duplicate).toBe(messages)
    expect(messages.references).toEqual([
      {
        id: 'message',
        conversationId: '555000@g.us',
        participant: '123@s.whatsapp.net',
      },
    ])
    expect(Object.isFrozen(messages.references)).toBe(true)
    expect(Object.isFrozen(messages.references[0])).toBe(true)
    expect(() =>
      messages.add(reference.conversationId, {
        ...reference,
        conversationId: '777@g.us',
      }),
    ).toThrow('outra conversa')
  })
})
