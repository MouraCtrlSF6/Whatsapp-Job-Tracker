import { describe, expect, it } from 'vitest'
import { ApplicationStatus } from '../../../../src/domain/job-applications/application-status.js'
import { ReadJobsHandler } from '../../../../src/application/handlers/read-jobs/read-jobs-handler.js'
import { MemoryJobs, job, record } from '../../../support/fakes.js'

describe('handlers de consulta', () => {
  it('combina candidatura e oportunidade com identidade interna e assinatura estável', async () => {
    const jobs = new MemoryJobs()

    jobs.snapshot.records = [record(job)]

    const snapshot = await jobs.queryHandlers.read.handle()

    expect(snapshot.location).toBe('Painel')
    expect(snapshot.records).toEqual([
      expect.objectContaining({
        job,
        ref: record(job).ref,
        applicationId: record(job).applicationId,
      }),
    ])
  })

  it('apresenta a candidatura completa sem consultar outro repository', async () => {
    const jobs = new MemoryJobs()

    jobs.snapshot.records = [record(job)]

    const handler = new ReadJobsHandler(jobs.applicationRepository, 'Painel')

    expect((await handler.handle()).records[0]?.job).toEqual(job)
  })

  it('preserva zeros no ID externo e recusa seleções ambíguas', async () => {
    const jobs = new MemoryJobs()

    jobs.snapshot.records = [record(job)]

    expect(
      (await jobs.queryHandlers.findByExternalId.handle(' 00042 ')).job.id,
    ).toBe('00042')
    await expect(
      jobs.queryHandlers.findByExternalId.handle('42'),
    ).rejects.toThrow('Nenhuma vaga')
    await expect(
      jobs.queryHandlers.findByExternalId.handle(' '),
    ).rejects.toThrow('Informe o ID')

    jobs.snapshot.records.push(record(job))

    await expect(
      jobs.queryHandlers.findByExternalId.handle('00042'),
    ).rejects.toThrow('Mais de uma vaga')
    await expect(
      jobs.queryHandlers.findByRef.handle(record(job).ref),
    ).rejects.toThrow('ambígua')
  })

  it('lista e conta todos os registros por status, sem o limite da consulta do agente', async () => {
    const jobs = new MemoryJobs()

    jobs.snapshot.records = Array.from({ length: 45 }, (_, index) =>
      record({
        ...job,
        id: String(index),
      }),
    )
    jobs.snapshot.records.push(
      record({
        ...job,
        status: ApplicationStatus.Rejected,
      }),
    )

    expect(await jobs.queryHandlers.count.handle()).toBe(46)
    expect(await jobs.queryHandlers.count.handle(' pendente ')).toBe(45)
    expect(await jobs.queryHandlers.list.handle('NEGATIVA')).toHaveLength(1)
    await expect(jobs.queryHandlers.list.handle('inexistente')).rejects.toThrow(
      'Status inválido',
    )
  })

  it('filtra texto sem acentos e links canônicos, com total antes do limite de 40', async () => {
    const jobs = new MemoryJobs()

    jobs.snapshot.records = Array.from({ length: 45 }, (_, index) =>
      record({
        ...job,
        id: String(index),
        title: 'Engenheiro de Aplicações',
        link: `https://example.org/jobs/${index}`,
      }),
    )

    const result = await jobs.queryHandlers.execute.handle({
      title: 'engenheiro de aplicacoes',
    })

    expect(result.total).toBe(45)
    expect(result.limited).toBe(true)
    expect(result.records).toHaveLength(40)

    const byLink = await jobs.queryHandlers.execute.handle({
      link: 'https://EXAMPLE.org/jobs/1',
    })

    expect(byLink.records).toHaveLength(1)
    expect(byLink.records[0]?.job.id).toBe('1')
    await expect(
      jobs.queryHandlers.execute.handle({ unknown: 'value' }),
    ).rejects.toThrow()
  })
})
