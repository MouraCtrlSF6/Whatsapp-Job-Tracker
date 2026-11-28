import { ReplyKind, ProposalKind } from '../../application/enums.js'

import { JOB_FIELDS, JobField, type Job } from '../../domain/job.js'

import { displayJobValue } from './job-value.js'

import type { BotReply, Proposal } from '../../application/models.js'

import type { ReplyPresenter } from '../../application/ports.js'

const labels = [
  'ID',
  'TÍTULO',
  'REGIÃO',
  'EMPRESA',
  'CONSULTORIA',
  'STATUS',
  'LINK',
]

function describeJob(job: Job): string {
  return JOB_FIELDS.map((field, index) => {
    const value = displayJobValue(field, job[field]) || '(sem ID)'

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
      const heading = reply.single
        ? 'A vaga foi encontrada:'
        : `Vagas encontradas: ${reply.jobs.length}`

      return `${heading}\n\n${reply.jobs.map(describeListedJob).join('\n\n') || 'Nenhuma vaga encontrada.'}`
    }

    if (reply.kind === ReplyKind.Notice) {
      return reply.text
    }

    if (reply.kind === ReplyKind.Committed) {
      return `Gravação verificada na planilha.\n${describeJob(reply.job)}`
    }

    return this.proposal(reply.proposal)
  }

  private proposal(proposal: Proposal): string {
    const before = proposal.before
      ? `Dados atuais:\n${describeJob(proposal.before.job)}\n\n`
      : ''

    const action =
      proposal.kind === ProposalKind.Create ? 'Cadastrar vaga' : 'Alterar vaga'

    return `${before}${action}:\n${describeJob(proposal.next)}\n\nPara gravar, responda confirmar ${proposal.code}. Para desistir, cancelar. Você pode pedir correções antes de confirmar. A proposta expira em 15 minutos.`
  }
}

function describeListedJob(job: Job): string {
  return [
    `- *${job.title}* — ${job.company}`,
    `- ID: ${job.id || '(sem ID)'}`,
    `- Região: ${displayJobValue(JobField.Region, job.region)}`,
    `- Consultoria: ${displayJobValue(JobField.Consultancy, job.consultancy)}`,
    `- Status: ${displayJobValue(JobField.Status, job.status)}`,
    `- Link: ${job.link}`,
  ].join('\n')
}

export { describeJob, TextPresenter }
