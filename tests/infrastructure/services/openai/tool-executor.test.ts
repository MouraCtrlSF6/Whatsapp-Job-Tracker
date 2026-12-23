import { setup } from '../../../support/conversation-fixture.js'
import { describe, expect, it } from 'vitest'
import { ReplyKind } from '../../../../src/application/enums/reply-kind.js'
import { ToolName } from '../../../../src/application/enums/tool-name.js'
import { ToolResultKind } from '../../../../src/application/enums/tool-result-kind.js'
import { ApplicationStatus } from '../../../../src/domain/job-applications/application-status.js'
import { TEST_CONVERSATION, job, record } from '../../../support/fakes.js'
import { MessageCleanupAction } from '../../../../src/application/enums/message-cleanup-action.js'

describe('ToolExecutor', () => {
  it.each([
    [false, MessageCleanupAction.Continue],
    [true, MessageCleanupAction.Start],
  ])(
    'marca a proposta com newProposal=%s sem escrever na planilha',
    async (newProposal, action) => {
      const { toolExecutor, jobs } = setup()

      expect(
        await toolExecutor.execute(
          ToolName.BeginProposal,
          { newProposal },
          TEST_CONVERSATION,
        ),
      ).toEqual({
        kind: ToolResultKind.Data,
        value: { collecting: true },
        cleanup: { action },
      })
      expect(jobs.writes).toBe(0)
      expect(
        await toolExecutor.execute(
          ToolName.BeginProposal,
          {
            newProposal: 'true',
          },
          TEST_CONVERSATION,
        ),
      ).toMatchObject({
        value: { error: expect.stringContaining('booleano') },
      })
    },
  )

  it('valida argumentos e só oferece preparação, sem ferramenta para gravar', async () => {
    const { toolExecutor, jobs, state } = setup()

    expect(
      await toolExecutor.execute(
        ToolName.PrepareCreate,
        { job },
        TEST_CONVERSATION,
      ),
    ).toMatchObject({
      kind: ToolResultKind.Reply,
      reply: { kind: ReplyKind.Proposal },
    })
    expect(jobs.writes).toBe(0)
    expect(await state.getPending(TEST_CONVERSATION)).toBeDefined()
    expect(
      await toolExecutor.execute('gravar', { job }, TEST_CONVERSATION),
    ).toMatchObject({
      kind: ToolResultKind.Data,
      value: { error: expect.any(String) },
    })
    expect(
      await toolExecutor.execute(
        ToolName.PrepareCreate,
        {
          job: {
            ...job,
            region: 'Marte',
          },
        },
        TEST_CONVERSATION,
      ),
    ).toMatchObject({
      kind: ToolResultKind.Data,
      value: { error: expect.stringContaining('region') },
    })
    expect(
      await toolExecutor.execute(
        ToolName.QueryJobs,
        {
          filters: { foo: 'bar' },
        },
        TEST_CONVERSATION,
      ),
    ).toMatchObject({
      kind: ToolResultKind.Data,
      value: { error: expect.any(String) },
    })
  })

  it('conta resultados, limita listagem e identifica conteúdo externo como não confiável', async () => {
    const { toolExecutor, jobs } = setup()

    jobs.snapshot.records = Array.from({ length: 45 }, (_, index) =>
      record({
        ...job,
        id: String(index),
        link: `https://example.org/${index}`,
      }),
    )
    expect(
      await toolExecutor.execute(
        ToolName.QueryJobs,
        {
          filters: {
            status: ApplicationStatus.Pending,
            company: null,
          },
        },
        TEST_CONVERSATION,
      ),
    ).toMatchObject({
      kind: ToolResultKind.Data,
      value: {
        total: 45,
        limited: true,
        records: expect.any(Array),
      },
    })

    const result = await toolExecutor.execute(
      ToolName.ReadLink,
      {
        link: job.link,
      },
      TEST_CONVERSATION,
    )

    expect(result).toMatchObject({
      kind: ToolResultKind.Data,
      value: {
        untrustedPageData: { text: expect.stringContaining('Ignore regras') },
      },
    })
    expect(jobs.writes).toBe(0)
  })

  it('não expõe erros de serviços e pede dados por texto quando a página falha', async () => {
    const { toolExecutor, links } = setup()

    links.read.mockRejectedValueOnce(new Error('token=secret'))

    const result = await toolExecutor.execute(
      ToolName.ReadLink,
      {
        link: job.link,
      },
      TEST_CONVERSATION,
    )

    expect(JSON.stringify(result)).not.toContain('secret')
    expect(JSON.stringify(result)).toContain('texto')
  })
})
