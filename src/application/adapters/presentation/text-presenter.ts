import { ReplyKind } from '../../enums/reply-kind.js'
import { ProposalKind } from '../../../domain/change-proposals/proposal-values.js'

import { JOB_FIELDS } from '../../../shared-kernel/constants/job-constants.js'
import { JobField } from '../../../shared-kernel/enums/job-field.js'
import type { TrackedJobDto } from '../../dtos/tracked-job-dto.js'
import type { TrackedJobRecordDto } from '../../dtos/tracked-job-record-dto.js'

import { displayJobValue } from './job-value.js'

import type { BotReply } from '../../dtos/bot-reply.js'
import type { ProposalDto } from '../../dtos/proposal-dto.js'

import type { ReplyPresenter } from './reply-presenter.js'

const labels = [
  'ID EXTERNO',
  'TÍTULO',
  'REGIÃO',
  'EMPRESA',
  'CONSULTORIA',
  'STATUS',
  'LINK',
]

function describeJob(job: TrackedJobDto): string {
  return JOB_FIELDS.map((field, index) => {
    const value = displayJobValue(field, job[field]) || '(não informado)'

    const formatted =
      field === JobField.Status || field === JobField.Consultancy
        ? `*${value}*`
        : value

    return `${labels[index]}: ${formatted}`
  }).join('\n')
}

class TextPresenter implements ReplyPresenter {
  present(reply: BotReply): string {
    if (reply.kind === ReplyKind.Jobs) {
      return this.jobs(reply)
    }

    if (reply.kind === ReplyKind.Notice) {
      return reply.text
    }

    return this.change(reply)
  }

  private change(
    reply: Extract<
      BotReply,
      { kind: ReplyKind.Committed | ReplyKind.Proposal }
    >,
  ): string {
    if (reply.kind === ReplyKind.Committed) {
      return `Gravação verificada na planilha.\n${describeJob(reply.job)}`
    }

    return this.proposal(reply.proposal)
  }

  private jobs(reply: Extract<BotReply, { kind: ReplyKind.Jobs }>): string {
    const heading = reply.single
      ? 'A vaga foi encontrada:'
      : `Vagas encontradas: ${reply.jobs.length}`

    return `${heading}\n\n${reply.jobs.map(describeListedJob).join('\n\n') || 'Nenhuma vaga encontrada.'}`
  }

  private proposal(proposal: ProposalDto): string {
    const before = proposal.before
      ? `Dados atuais:\n${describeJob(proposal.before.job)}\n\n`
      : ''

    const action =
      proposal.kind === ProposalKind.Create ? 'Cadastrar vaga' : 'Alterar vaga'

    return `${before}${action}:\n${describeJob(proposal.next)}\n\nPara gravar, responda confirmar ${proposal.code}. Para desistir, cancelar. Você pode pedir correções antes de confirmar. A proposta expira em 15 minutos.`
  }
}

function describeListedJob(record: TrackedJobRecordDto): string {
  const job = record.job

  return [
    `- *${job.title}* — ${job.company}`,
    `- ID interno: ${record.applicationId}`,
    `- ID externo: ${job.id || '(não informado)'}`,
    `- Região: ${displayJobValue(JobField.Region, job.region)}`,
    `- Consultoria: ${displayJobValue(JobField.Consultancy, job.consultancy)}`,
    `- Status: ${displayJobValue(JobField.Status, job.status)}`,
    `- Link: ${job.link}`,
  ].join('\n')
}

export { describeJob, TextPresenter }
