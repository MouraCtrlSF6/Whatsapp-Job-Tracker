import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ProcessMessageService } from '../../../src/application/service/message-processor/process-message-service.js'
import { MessageCleanupService } from '../../../src/application/service/message-cleanup-service/message-cleanup-service.js'
import { SqliteMessageCleanupStore } from '../../../src/infrastructure/persistence/sqlite/sqlite-message-cleanup-store.js'
import { TextPresenter } from '../../../src/application/adapters/presentation/text-presenter.js'
import { MessageCleanupAction } from '../../../src/application/enums/message-cleanup-action.js'
import type { SentMessageKey } from '../../../src/application/dtos/sent-message-key.js'
import type { ConversationInput } from '../../../src/application/handlers/conversation/iconversation-handler.js'
import type { BotReply } from '../../../src/application/dtos/bot-reply.js'
import { ReplyKind } from '../../../src/application/enums/reply-kind.js'
import { ProposalKind } from '../../../src/domain/change-proposals/proposal-values.js'
import { notice } from '../../../src/application/mappers/bot-reply-mapper.js'
import { job, record, MemoryState } from '../../support/fakes.js'
import { ApplicationStatus } from '../../../src/domain/job-applications/application-status.js'
import { TEST_CONVERSATION } from '../../support/fakes.js'
import { setup as conversationSetup } from '../../support/conversation-fixture.js'

const resources: Array<() => void> = []

const collecting = (action = MessageCleanupAction.Continue): BotReply => ({
  ...notice('Qual é a empresa?'),
  cleanup: { action },
})

const key = (id: string, remoteJid = 'same-number'): SentMessageKey => ({
  id,
  remoteJid,
  fromMe: true,
})

const committed = (
  proposalId = 'proposal',
  proposalKind = ProposalKind.Create,
): BotReply => ({
  kind: ReplyKind.Committed,
  job,
  proposalId,
  proposalKind,
})

function setup(path = ':memory:') {
  const store = new SqliteMessageCleanupStore(path)

  resources.push(() => store.close())

  let sequence = 0

  const log = { error: vi.fn() }

  const cleanup = new MessageCleanupService(
    store,
    { next: () => `flow-${++sequence}` },
    log,
  )

  const history = new MemoryState()

  const conversation = {
    handle: vi.fn<(input: ConversationInput) => Promise<BotReply>>(),
  }

  let outgoing = 0

  const sender = {
    send: vi.fn(
      async (
        destination: string,
        _text: string,
        sent?: (key: SentMessageKey) => void,
      ) => {
        sent?.(key(`bot-${++outgoing}`, destination))
      },
    ),
    delete: vi.fn(async (_key: SentMessageKey) => {}),
  }

  const processor = new ProcessMessageService(
    history,
    history,
    conversation,
    new TextPresenter(),
    sender,
    log,
    cleanup,
  )

  const receive = async (
    id: string,
    reply: BotReply,
    destination = 'same-number',
  ) => {
    conversation.handle.mockResolvedValueOnce(reply)
    await processor.enqueue({
      id,
      replyTo: destination,
      text: 'mensagem manual',
    })
  }

  const bind = () => {
    const active = store.active()!

    store.activate({
      ...active,
      proposalId: 'proposal',
    })
  }

  return {
    store,
    log,
    cleanup,
    conversation,
    sender,
    processor,
    receive,
    bind,
    history,
  }
}

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: 1000 }))

afterEach(() => {
  vi.useRealTimers()

  for (const close of resources.splice(0).reverse()) {
    close()
  }
})

describe('limpeza das respostas do bot', () => {
  it('limpa seleção, proposta e correção de edição após confirmar, preservando consultas e sucesso', async () => {
    const actual = conversationSetup()

    actual.jobs.snapshot.records = [record(job)]
    actual.confirm.execute.mockRestore()
    actual.reconcile.execute.mockRestore()

    const { receive, conversation, sender, processor } = setup()

    await receive('select', collecting(MessageCleanupAction.Start))
    await receive('query', notice('Consulta independente'))

    const proposal = await actual.prepare.prepareEdit.handle({
      conversationId: TEST_CONVERSATION,
      ref: record(job).ref,
      job: { ...job, title: 'Título editado' },
    })

    await receive('proposal', proposal)

    const correction = await actual.prepare.prepareEdit.handle({
      conversationId: TEST_CONVERSATION,
      ref: record(job).ref,
      job: { ...job, title: 'Título corrigido' },
    })

    await receive('correction', correction)
    conversation.handle.mockImplementationOnce((text) =>
      actual.conversation.handle(text),
    )
    await processor.enqueue({
      id: 'confirm',
      replyTo: 'same-number',
      text: `confirmar ${(await actual.state.getPending())!.code}`,
    })

    expect(actual.jobs.writes).toBe(1)
    expect(actual.jobs.snapshot.records[0]!.job.title).toBe('Título corrigido')
    expect(sender.delete.mock.calls.map(([message]) => message.id)).toEqual([
      'bot-1',
      'bot-3',
      'bot-4',
    ])
    expect(sender.send.mock.calls.at(-1)?.[1]).toContain('Gravação verificada')
  })

  it.each(['aplicar', 'aprovar', 'rejeitar'])(
    'limpa a proposta de %s sem incluir mensagens de outra operação',
    async (command) => {
      const actual = conversationSetup()

      actual.jobs.snapshot.records = [record(job)]
      actual.confirm.execute.mockRestore()
      actual.reconcile.execute.mockRestore()

      const { receive, conversation, sender, processor } = setup()

      await receive('old-operation', collecting())
      await receive('command', await actual.converse(`${command} ${job.id}`))
      conversation.handle.mockImplementationOnce((text) =>
        actual.conversation.handle(text),
      )
      await processor.enqueue({
        id: 'confirm',
        replyTo: 'same-number',
        text: `confirmar ${(await actual.state.getPending())!.code}`,
      })

      expect(actual.jobs.writes).toBe(1)
      expect(actual.jobs.snapshot.records[0]!.job.status).not.toBe(
        ApplicationStatus.Pending,
      )
      expect(sender.delete.mock.calls.map(([message]) => message.id)).toEqual([
        'bot-2',
      ])
    },
  )

  it('não limpa mensagens quando a confirmação pertence a outra proposta', async () => {
    const { receive, bind, sender } = setup()

    await receive('request', collecting())
    bind()
    await receive('confirmation', committed('another-proposal'))

    expect(sender.delete).not.toHaveBeenCalled()
  })

  it('protege permanentemente uma referência registrada como confirmação', async () => {
    const { receive, bind, sender } = setup()

    sender.send.mockImplementation(async (destination, _text, sent) =>
      sent?.(key('same-key', destination)),
    )
    await receive('request', collecting())
    bind()
    await receive('confirm', committed())

    expect(sender.delete).not.toHaveBeenCalled()
  })

  it('mantém a confirmação quando falha a preparação do rastreamento', async () => {
    const { receive, bind, sender, store, log } = setup()

    await receive('request', collecting())
    bind()
    vi.spyOn(store, 'prepareDelivery').mockImplementationOnce(() => {
      throw new Error('Disk full')
    })
    await receive('confirm', committed())

    expect(sender.send.mock.calls.at(-1)?.[1]).toContain('Gravação verificada')
    expect(sender.delete).not.toHaveBeenCalled()
    expect(log.error).toHaveBeenCalledWith('message_cleanup_prepare_failed')
  })

  it.each([ProposalKind.Create, ProposalKind.Edit])(
    'mantém o vínculo de %s incerto até reconciliação posterior à validade',
    async (proposalKind) => {
      const { receive, bind, sender } = setup()

      await receive('request', collecting())
      bind()
      vi.setSystemTime(1000 + 16 * 60000)
      await receive('uncertain', {
        ...notice('Resultado incerto'),
        cleanup: {
          action: MessageCleanupAction.Continue,
          proposalId: 'proposal',
          expiresAt: Number.MAX_SAFE_INTEGER,
        },
      })
      await receive('query', notice('Consulta independente'))
      await receive('reconcile', committed('proposal', proposalKind))

      expect(sender.delete.mock.calls.map(([message]) => message.id)).toEqual([
        'bot-1',
        'bot-2',
      ])
    },
  )

  it('preserva mensagens manuais do mesmo número, consultas e a confirmação final', async () => {
    const { receive, bind, sender, history } = setup()

    await receive('manual-1', collecting())
    await receive('manual-prefix-copy', notice('Consulta independente'))
    await receive('manual-2', collecting())
    bind()
    await receive('manual-confirm', committed())

    expect(sender.delete.mock.calls.map(([message]) => message.id)).toEqual([
      'bot-1',
      'bot-3',
    ])
    expect(history.history()).toHaveLength(8)
    expect(sender.send.mock.invocationCallOrder.at(-1)).toBeLessThan(
      sender.delete.mock.invocationCallOrder[0]!,
    )
  })

  it('registra cada trecho e preserva os trechos da confirmação', async () => {
    const { receive, bind, sender } = setup()

    sender.send.mockImplementation(async (destination, _text, sent) => {
      sent?.(key('chunk-1', destination))
      sent?.(key('chunk-2', destination))
    })
    await receive('request', collecting())
    bind()
    sender.send.mockImplementation(async (destination, _text, sent) => {
      sent?.(key('final-1', destination))
      sent?.(key('final-2', destination))
    })
    await receive('confirm', committed())

    expect(sender.delete.mock.calls.map(([message]) => message.id)).toEqual([
      'chunk-1',
      'chunk-2',
    ])
  })

  it('aguarda o envio completo da confirmação e permite reentrega sem repetir o cadastro ou a limpeza', async () => {
    const { receive, bind, sender, processor, conversation } = setup()

    await receive('request', collecting())
    bind()
    sender.send.mockImplementationOnce(async (destination, _text, sent) => {
      sent?.(key('partial-final', destination))

      throw new Error('Offline')
    })
    await receive('confirm', committed())
    expect(sender.delete).not.toHaveBeenCalled()
    await processor.enqueue({
      id: 'confirm',
      replyTo: 'same-number',
      text: 'confirmar',
    })
    await processor.enqueue({
      id: 'confirm',
      replyTo: 'same-number',
      text: 'confirmar',
    })

    expect(conversation.handle).toHaveBeenCalledTimes(2)
    expect(sender.delete.mock.calls.map(([message]) => message.id)).toEqual([
      'bot-1',
    ])
  })

  it('mantém trechos intermediários enviados antes de uma falha na lista de limpeza', async () => {
    const { receive, bind, sender } = setup()

    sender.send.mockImplementationOnce(async (destination, _text, sent) => {
      sent?.(key('partial-question', destination))

      throw new Error('Offline')
    })
    await receive('request', collecting())
    bind()
    await receive('confirm', committed())

    expect(sender.delete).toHaveBeenCalledWith(key('partial-question'))
  })

  it('continua após falha individual de exclusão e não tenta novamente', async () => {
    const { receive, bind, sender, processor, log } = setup()

    await receive('one', collecting())
    await receive('two', collecting())
    bind()
    sender.delete.mockRejectedValueOnce(new Error('segredo'))
    await receive('confirm', committed())
    await processor.enqueue({
      id: 'confirm',
      replyTo: 'same-number',
      text: 'confirmar',
    })

    expect(sender.delete).toHaveBeenCalledTimes(2)
    expect(log.error).toHaveBeenCalledWith('message_cleanup_delete_failed')
    expect(JSON.stringify(log.error.mock.calls)).not.toContain('segredo')
  })

  it('não apaga mensagens cujo envio não forneceu chave ou cujo registro falhou', async () => {
    const { receive, bind, sender, store } = setup()

    sender.send.mockImplementationOnce(async () => {})
    await receive('no-key', collecting())
    vi.spyOn(store, 'record').mockImplementationOnce(() => {
      throw new Error('Disk full')
    })
    await receive('no-record', collecting())
    bind()
    await receive('confirm', committed())

    expect(sender.delete).not.toHaveBeenCalled()
  })

  it('rejeita chaves inválidas e de outra conversa mesmo com fromMe=true', async () => {
    const { receive, bind, sender } = setup()

    sender.send.mockImplementationOnce(async (_destination, _text, sent) => {
      sent?.(key('manual', 'other-chat'))
      sent?.({
        ...key('not-own'),
        fromMe: false,
      })
      sent?.(key(''))
    })
    await receive('request', collecting())
    bind()
    await receive('confirm', committed())

    expect(sender.delete).not.toHaveBeenCalled()
  })

  it.each([MessageCleanupAction.End, MessageCleanupAction.Start])(
    'não limpa um fluxo anterior após %s',
    async (action) => {
      const { receive, bind, sender } = setup()

      await receive('old', collecting())
      bind()
      await receive('replacement', collecting(action))
      await receive('confirm', committed())

      expect(sender.delete).not.toHaveBeenCalled()
    },
  )

  it('abandona coleta expirada sem incorporar suas mensagens no novo fluxo', async () => {
    const { receive, bind, sender } = setup()

    await receive('old', collecting())
    vi.setSystemTime(1000 + 16 * 60000)
    await receive('new', collecting())
    bind()
    await receive('confirm', committed())

    expect(sender.delete.mock.calls.map(([message]) => message.id)).toEqual([
      'bot-2',
    ])
  })

  it('preserva confirmações sem vínculo e limpa mensagens de edição vinculada', async () => {
    const { receive, bind, sender } = setup()

    await receive('old-confirm', committed())
    await receive('request', collecting())
    bind()
    await receive('edit-confirm', {
      ...committed(),
      proposalKind: ProposalKind.Edit,
    } as BotReply)

    expect(sender.delete.mock.calls.map(([message]) => message.id)).toEqual([
      'bot-2',
    ])
  })

  it.each([ProposalKind.Create, ProposalKind.Edit])(
    'sobrevive a reinício e limpa %s nas conversas originais após reconciliação',
    async (proposalKind) => {
      const directory = mkdtempSync(join(tmpdir(), 'tracker-cleanup-'))

      resources.push(() =>
        rmSync(directory, {
          recursive: true,
          force: true,
        }),
      )

      const path = join(directory, 'state.sqlite')

      const first = setup(path)

      await first.receive('one', collecting(), 'chat-a')
      first.bind()
      await first.receive('two', collecting(), 'chat-b')
      resources.pop()!()

      const second = setup(path)

      vi.setSystemTime(1000 + 60 * 60000)
      await second.receive(
        'reconcile',
        committed('proposal', proposalKind),
        'chat-b',
      )

      expect(
        second.sender.delete.mock.calls.map(([message]) => [
          message.remoteJid,
          message.id,
        ]),
      ).toEqual([
        ['chat-a', 'bot-1'],
        ['chat-b', 'bot-2'],
      ])
    },
  )

  it('integra proposta, correção e confirmação dos handlers reais sem gravar duas vezes', async () => {
    const actual = conversationSetup()

    actual.confirm.execute.mockRestore()
    actual.reconcile.execute.mockRestore()

    const { receive, conversation, sender, processor } = setup()

    await receive('collect', collecting())

    const proposal = await actual.prepare.prepareCreate.handle({
      conversationId: TEST_CONVERSATION,
      job: job,
    })

    await receive('proposal', proposal)

    const correction = await actual.prepare.prepareCreate.handle({
      conversationId: TEST_CONVERSATION,
      job: {
        ...job,
        title: 'Título corrigido',
      },
    })

    await receive('correction', correction)
    conversation.handle.mockImplementationOnce((text) =>
      actual.conversation.handle(text),
    )
    await processor.enqueue({
      id: 'confirm',
      replyTo: 'same-number',
      text: `confirmar ${(await actual.state.getPending())!.code}`,
    })

    expect(actual.jobs.writes).toBe(1)
    expect(sender.delete.mock.calls.map(([message]) => message.id)).toEqual([
      'bot-1',
      'bot-2',
      'bot-3',
    ])
    expect(sender.send.mock.calls.at(-1)?.[1]).toContain('Título corrigido')
  })
})
