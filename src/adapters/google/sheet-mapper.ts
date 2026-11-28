import { BusinessError } from '../../domain/errors.js'

import { createJob, JOB_FIELDS, jobSignature } from '../../domain/job.js'

import type { JobRecord, JobSnapshot } from '../../application/models.js'

import { domainValue } from './sheet-presentation.js'

const HEADERS = [
  'ID',
  'TÍTULO',
  'REGIÃO',
  'EMPRESA',
  'CONSULTORIA',
  'STATUS',
  'LINK',
] as const

const quoteSheet = (title: string) => `'${title.replace(/'/g, "''")}'`

function hasTemplateHeaders(row?: unknown[]): boolean {
  return HEADERS.every(
    (header, index) => String(row?.[index] ?? '').trim() === header,
  )
}

function isGuidance(cells: string[], row: number): boolean {
  return (
    row === 2 &&
    cells[0] === 'Identificador da vaga (se houver)' &&
    cells[1] === 'Título da Vaga' &&
    cells[6] === 'Link da vaga'
  )
}

function mapRecord(cells: string[], row: number): JobRecord {
  try {
    const job = createJob(
      Object.fromEntries(
        JOB_FIELDS.map((field, index) => [
          field,
          domainValue(field, cells[index]!),
        ]),
      ),
    )

    return {
      row,
      job,
      ref: jobSignature(job),
    }
  } catch {
    throw new BusinessError(
      `Dados inválidos na linha ${row}. Corrija essa linha na planilha antes de continuar.`,
    )
  }
}

function parseSheet(location: string, rows: unknown[][]): JobSnapshot {
  if (!hasTemplateHeaders(rows[0])) {
    throw new BusinessError('Os cabeçalhos A1:G1 não correspondem ao template.')
  }

  const records: JobRecord[] = []

  for (let index = 1; index < rows.length; index++) {
    const cells = JOB_FIELDS.map((_, column) =>
      String(rows[index]?.[column] ?? ''))

    if (cells.every((cell) => !cell.trim()) || isGuidance(cells, index + 1)) {
      continue
    }

    records.push(mapRecord(cells, index + 1))
  }

  return {
    location,
    records,
  }
}

export { HEADERS, quoteSheet, hasTemplateHeaders, parseSheet }
