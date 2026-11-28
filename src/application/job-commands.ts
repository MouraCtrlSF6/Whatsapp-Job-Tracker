import { ApplicationStatus, type Job } from '../domain/job.js'

import { BusinessError } from '../domain/errors.js'

import { ReplyKind } from './enums.js'

import { notice } from './models.js'

import type { BotReply, JobRecord } from './models.js'

import type {
  ChangePreparation,
  DirectJobCommands,
  JobRepository,
} from './ports.js'

class JobCommands implements DirectJobCommands {
  constructor(
    private dependencies: {
      jobs: JobRepository
      prepare: ChangePreparation
    },
  ) {}

  async verify(id: string): Promise<BotReply> {
    const record = await this.find(id)

    return {
      kind: ReplyKind.Jobs,
      jobs: [record.job],
      single: true,
    }
  }

  async list(status: string): Promise<BotReply> {
    const jobs = await this.filteredJobs(status)

    return {
      kind: ReplyKind.Jobs,
      jobs,
      single: false,
    }
  }

  async count(status: string): Promise<BotReply> {
    const jobs = await this.filteredJobs(status)

    return notice(`Vagas encontradas: ${jobs.length}`)
  }

  private async filteredJobs(status: string): Promise<Job[]> {
    const filter = status.trim().toLocaleLowerCase('pt-BR')

    const selected = Object.values(ApplicationStatus).find(
      (value) => value.toLocaleLowerCase('pt-BR') === filter,
    )

    if (filter && !selected) {
      throw new BusinessError(
        `Status inválido. Use: ${Object.values(ApplicationStatus).join(', ')}.`,
      )
    }

    const snapshot = await this.dependencies.jobs.read()

    return snapshot.records
      .filter(({ job }) => !selected || job.status === selected)
      .map(({ job }) => job)
  }

  async setStatus(id: string, status: ApplicationStatus): Promise<BotReply> {
    const record = await this.find(id)

    return this.dependencies.prepare.edit({
      ref: record.ref,
      job: {
        ...record.job,
        status,
      },
    })
  }

  private async find(id: string): Promise<JobRecord> {
    const identifier = id.trim()

    if (!identifier) {
      throw new BusinessError(
        'Informe o ID da vaga. Exemplo: !tracker verificar ID.',
      )
    }

    const snapshot = await this.dependencies.jobs.read()

    const matches = snapshot.records.filter(({ job }) => job.id === identifier)

    if (!matches.length) {
      throw new BusinessError('Nenhuma vaga encontrada com esse ID.')
    }

    if (matches.length > 1) {
      throw new BusinessError(
        'Mais de uma vaga possui esse ID. Use a conversa para selecionar a empresa e a vaga antes de editar.',
      )
    }

    return matches[0]!
  }
}

export { JobCommands }
