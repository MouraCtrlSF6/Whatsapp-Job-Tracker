import { BusinessError } from '../../errors.js'
import { textField } from '../../validation.js'

interface IProposalMessageReference {
  readonly id: string
  readonly conversationId: string
  readonly participant?: string
}

class ProposalMessages {
  private readonly _references: readonly IProposalMessageReference[]

  public constructor(
    conversationId: string,
    references: readonly IProposalMessageReference[],
  ) {
    const unique = new Map<string, IProposalMessageReference>()

    for (const reference of references) {
      if (reference.conversationId !== conversationId) {
        throw new BusinessError('Mensagem pertence a outra conversa.')
      }

      const id = textField(reference.id, 'messageId', 200)

      if (!unique.has(id)) {
        unique.set(
          id,
          Object.freeze({
            id,
            conversationId,
            ...(reference.participant !== undefined && {
              participant: textField(reference.participant, 'participant', 200),
            }),
          }),
        )
      }
    }

    this._references = Object.freeze([...unique.values()])
    Object.freeze(this)
  }

  public get references(): readonly IProposalMessageReference[] {
    return this._references
  }

  public add(
    conversationId: string,
    reference: IProposalMessageReference,
  ): ProposalMessages {
    const next = new ProposalMessages(conversationId, [
      ...this.references,
      reference,
    ])

    return next.references.length === this.references.length ? this : next
  }
}

export { ProposalMessages }

export type { IProposalMessageReference }
