import { BusinessError } from '../../../../domain/errors.js'

const APPLICATION_HEADERS = [
  'APPLICATION_ID',
  'EXTERNAL_ID',
  'TITLE',
  'REGION',
  'COMPANY',
  'CONSULTANCY',
  'STATUS',
  'LINK',
] as const

const LOCALIZED_APPLICATION_HEADERS = [
  'ID',
  'ID EXTERNO',
  'TÍTULO',
  'REGIÃO',
  'EMPRESA',
  'CONSULTORIA',
  'STATUS',
  'LINK',
] as const

function normalizeApplicationHeaders(
  headers: readonly unknown[],
): readonly string[] {
  if (headers.length !== APPLICATION_HEADERS.length) {
    throw new BusinessError(
      'Cabeçalhos incompatíveis: são exigidas oito colunas.',
    )
  }

  return APPLICATION_HEADERS.map((expected, index) => {
    const input = headers[index]

    const normalized =
      typeof input === 'string'
        ? input.normalize('NFC').trim().toLocaleUpperCase('pt-BR')
        : undefined

    if (
      normalized !== expected &&
      normalized !== LOCALIZED_APPLICATION_HEADERS[index]
    ) {
      throw new BusinessError(
        'Cabeçalhos incompatíveis: confira nomes e ordem das colunas.',
      )
    }

    return expected
  })
}

export {
  APPLICATION_HEADERS,
  LOCALIZED_APPLICATION_HEADERS,
  normalizeApplicationHeaders,
}
