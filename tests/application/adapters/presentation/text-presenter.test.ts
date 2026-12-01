import { describe, expect, it } from 'vitest'

import { TextPresenter } from '../../../../src/application/adapters/presentation/text-presenter.js'

import {
  ProposalKind,
  ProposalState,
} from '../../../../src/domain/change-proposals/proposal-values.js'
import { ReplyKind } from '../../../../src/application/enums/reply-kind.js'

import { ApplicationStatus } from '../../../../src/domain/job-applications/application-status.js'
import {
  Consultancy,
  JobRegion,
} from '../../../../src/domain/job-applications/opportunity-values.js'

import { job, record } from '../../../support/fakes.js'

describe('apresentação das vagas no WhatsApp', () => {
  const presenter = new TextPresenter()

  it('exibe uma vaga encontrada no formato do comando verificar', () => {
    expect(
      presenter.present({
        kind: ReplyKind.Jobs,
        jobs: [job],
        single: true,
      }),
    ).toBe(
      `A vaga foi encontrada:\n\n- *Backend Engineer* — Empresa Exemplo\n- ID: 00042\n- Região: ⚽ Brasil\n- Consultoria: NÃO\n- Status: 🚨 PENDENTE\n- Link: https://example.org/jobs/42`,
    )
  })

  it('inclui a contagem total no cabeçalho e todos os registros da listagem', () => {
    const reply = presenter.present({
      kind: ReplyKind.Jobs,
      single: false,
      jobs: [
        job,
        {
          ...job,
          id: '99',
        },
      ],
    })

    expect(reply).toMatch(/^Vagas encontradas: 2\n\n/)
    expect(reply).toContain('- ID: 00042')
    expect(reply).toContain('- ID: 99')
    expect(
      presenter.present({
        kind: ReplyKind.Jobs,
        single: false,
        jobs: [],
      }),
    ).toBe('Vagas encontradas: 0\n\nNenhuma vaga encontrada.')
  })

  it.each([
    [ApplicationStatus.Applied, '✨ APLICADO'],
    [ApplicationStatus.Pending, '🚨 PENDENTE'],
    [ApplicationStatus.NotApplicable, '🧐 NÃO SE APLICA'],
    [ApplicationStatus.Rejected, '🤡 NEGATIVA'],
    [ApplicationStatus.Offered, '🎉 POSITIVA'],
  ])('apresenta o status %s com emoji e caixa alta', (status, expected) => {
    const reply = presenter.present({
      kind: ReplyKind.Committed,
      job: {
        ...job,
        status,
      },
    })

    expect(reply).toContain(`STATUS: *${expected}*`)
  })

  it.each([
    [JobRegion.Brazil, '⚽ Brasil'],
    [JobRegion.NorthAmerica, '🍟 América do Norte'],
    [JobRegion.Emea, '🥖 EMEA'],
  ])('apresenta a região %s com o prefixo correto', (region, expected) => {
    const reply = presenter.present({
      kind: ReplyKind.Committed,
      job: {
        ...job,
        region,
      },
    })

    expect(reply).toContain(`REGIÃO: ${expected}`)
  })

  it.each([
    [Consultancy.Yes, 'SIM'],
    [Consultancy.No, 'NÃO'],
  ])(
    'apresenta consultoria %s em caixa alta sem alterar os dados da vaga',
    (consultancy, expected) => {
      const value = {
        ...job,
        consultancy,
      }

      const original = { ...value }

      const reply = presenter.present({
        kind: ReplyKind.Committed,
        job: value,
      })

      expect(reply).toContain(`CONSULTORIA: *${expected}*`)
      expect(reply).toContain(`TÍTULO: ${job.title}`)
      expect(reply).toContain(`LINK: ${job.link}`)
      expect(value).toEqual(original)
    },
  )

  it.each([ProposalKind.Create, ProposalKind.Edit])(
    'formata a proposta %s e preserva o comando de confirmação',
    (kind) => {
      const reply = presenter.present({
        kind: ReplyKind.Proposal,
        proposal: {
          code: 'ABC123',
          kind,
          location: 'Painel',
          next: {
            ...job,
            status: ApplicationStatus.Applied,
          },
          ...(kind === ProposalKind.Edit ? { before: record(job) } : {}),
          expiresAt: 900000,
          state: ProposalState.Prepared,
        },
      })

      expect(reply).toContain('STATUS: *✨ APLICADO*')
      expect(reply).toContain('REGIÃO: ⚽ Brasil')
      expect(reply).toContain('confirmar ABC123')
      expect(reply).toContain('cancelar')

      if (kind === ProposalKind.Edit) {
        expect(reply).toContain('Dados atuais:')
        expect(reply).toContain('STATUS: *🚨 PENDENTE*')
      }
    },
  )

  it('preserva avisos livres e links que contenham palavras de status', () => {
    const text = 'Aplicado é parte do título em https://example.org/Pendente'

    expect(
      presenter.present({
        kind: ReplyKind.Notice,
        text,
      }),
    ).toBe(text)
  })
})
