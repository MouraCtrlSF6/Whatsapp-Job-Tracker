import { setup } from '../support/conversation-fixture.js'
import { describe, expect, it } from 'vitest'
import { ReplyKind } from '../../src/application/enums/reply-kind.js'
import { ToolName } from '../../src/application/enums/tool-name.js'
import { ToolResultKind } from '../../src/application/enums/tool-result-kind.js'
import { ApplicationStatus } from '../../src/domain/job-applications/application-status.js'
import { job, record } from '../support/fakes.js'

describe('DispatchTools', () => {
  it('valida argumentos e só oferece preparação, sem ferramenta para gravar', async () => {
    const { tools, jobs, state } = setup()

    expect(await tools.execute(ToolName.PrepareCreate, { job })).toMatchObject({
      kind: ToolResultKind.Reply,
      reply: { kind: ReplyKind.Proposal },
    })
    expect(jobs.writes).toBe(0)
    expect(state.pending()).toBeDefined()
    expect(await tools.execute('gravar', { job })).toMatchObject({
      kind: ToolResultKind.Data,
      value: { error: expect.any(String) },
    })
    expect(
      await tools.execute(ToolName.PrepareCreate, {
        job: {
          ...job,
          region: 'Marte',
        },
      }),
    ).toMatchObject({
      kind: ToolResultKind.Data,
      value: { error: expect.stringContaining('region') },
    })
    expect(
      await tools.execute(ToolName.QueryJobs, { filters: { foo: 'bar' } }),
    ).toMatchObject({
      kind: ToolResultKind.Data,
      value: { error: expect.any(String) },
    })
  })

  it('conta resultados, limita listagem e identifica conteúdo externo como não confiável', async () => {
    const { tools, jobs } = setup()

    jobs.snapshot.records = Array.from({ length: 45 }, (_, index) =>
      record({
        ...job,
        id: String(index),
        link: `https://example.org/${index}`,
      }),
    )
    expect(
      await tools.execute(ToolName.QueryJobs, {
        filters: {
          status: ApplicationStatus.Pending,
          company: null,
        },
      }),
    ).toMatchObject({
      kind: ToolResultKind.Data,
      value: {
        total: 45,
        limited: true,
        records: expect.any(Array),
      },
    })

    const result = await tools.execute(ToolName.ReadLink, { link: job.link })

    expect(result).toMatchObject({
      kind: ToolResultKind.Data,
      value: {
        untrustedPageData: { text: expect.stringContaining('Ignore regras') },
      },
    })
    expect(jobs.writes).toBe(0)
  })

  it('não expõe erros de serviços e pede dados por texto quando a página falha', async () => {
    const { tools, links } = setup()

    links.read.mockRejectedValueOnce(new Error('token=secret'))

    const result = await tools.execute(ToolName.ReadLink, { link: job.link })

    expect(JSON.stringify(result)).not.toContain('secret')
    expect(JSON.stringify(result)).toContain('texto')
  })
})
