import { describe, expect, it } from 'vitest'
import { LegacyJobSheet } from '../../../../src/infrastructure/persistence/migrations/legacy-job-sheet.js'
import {
  OPPORTUNITY_HEADERS,
  LEGACY_APPLICATION_HEADERS,
} from '../../../../src/infrastructure/persistence/migrations/legacy-sheet-mapper.js'
import { job } from '../../../support/fakes.js'
import { MemorySpreadsheets } from '../../../support/memory-spreadsheets.js'
function setup() {
  const service = new MemorySpreadsheets()

  service.tables.set('Oportunidades', [
    [...OPPORTUNITY_HEADERS],
    [
      'op',
      job.id,
      job.title,
      job.region,
      job.company,
      job.consultancy,
      job.link,
    ],
  ])
  service.tables.set('Candidaturas', [
    [...LEGACY_APPLICATION_HEADERS],
    ['app', 'op', job.status],
  ])

  return {
    service,
    reader: new LegacyJobSheet(
      service,
      'Oportunidades',
      'Candidaturas'
    ),
  }
}

describe('leitura das duas abas anteriores', () => {
  it('lê somente as origens explícitas, preservando IDs e valores sem I/O de escrita', async () => {
    const { service, reader } = setup()

    const source = await reader.read()

    expect(source.opportunities[0]).toMatchObject({
      id: 'op',
      opportunity: { externalId: '00042' },
    })
    expect(source.applications[0]).toEqual({
      id: 'app',
      opportunityId: 'op',
      status: job.status,
    })
    expect(service.append).not.toHaveBeenCalled()
    expect(service.update).not.toHaveBeenCalled()
    expect(service.ensureSheet).not.toHaveBeenCalled()
  })
  it('recusa o formato de sete colunas anterior aos agregados e origens iguais', async () => {
    const { service, reader } = setup()

    service.tables.set('Oportunidades', [
      ['ID', 'Título', 'Região', 'Empresa', 'Consultoria', 'Status', 'Link'],
    ])
    await expect(reader.read()).rejects.toThrow('Cabeçalhos')
    await expect(
      new LegacyJobSheet(
        service,
        'Candidaturas',
        'Candidaturas'
      ).read(),
    ).rejects.toThrow('diferentes')
  })
  it('recusa células numéricas, valores normalizados, status inválidos e colunas inesperadas', async () => {
    const { service, reader } = setup()

    const rows = service.tables.get('Oportunidades')!

    rows[1]![0] = ' op '
    await expect(reader.read()).rejects.toThrow('Identidade')
    rows[1]![0] = 'op'
    rows[1]![2] = ' título '
    await expect(reader.read()).rejects.toThrow('persistido')
    rows[1]![2] = job.title
    rows[1]!.push('extra')
    await expect(reader.read()).rejects.toThrow('colunas')
    rows[1]!.pop()
    service.values.mockResolvedValueOnce([
      [...OPPORTUNITY_HEADERS],
      ['op', 42, job.title, job.region, job.company, job.consultancy, job.link],
    ])
    await expect(reader.read()).rejects.toThrow('texto')
    service.tables.get('Candidaturas')![1]![2] = 'Inválido'
    await expect(reader.read()).rejects.toThrow('status')
  })
})
