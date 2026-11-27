import { BusinessError } from './errors.js'

function objectInput(
  input: unknown,
  allowed: readonly string[],
): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new BusinessError('Informe um objeto com os campos esperados.')
  }

  const value = input as Record<string, unknown>

  if (Object.keys(value).some((key) => !allowed.includes(key))) {
    throw new BusinessError('Há campos desconhecidos no pedido.')
  }

  return value
}

function textField(
  value: unknown,
  field: string,
  max: number,
  optional = false,
): string {
  if (optional && value === undefined) {
    return ''
  }

  if (
    typeof value !== 'string' ||
    value.length > max ||
    (!optional && !value.trim())
  ) {
    throw new BusinessError(`Campo inválido ou ausente: ${field}.`)
  }

  return value.trim()
}

function enumField<T extends string>(
  value: unknown,
  field: string,
  allowed: readonly T[],
): T {
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw new BusinessError(
      `Campo inválido: ${field}. Valores: ${allowed.join(', ')}.`,
    )
  }

  return value as T
}

function httpLink(value: unknown): string {
  const link = textField(
    value,
    'link',
    2048,
  )

  try {
    const url = new URL(link)

    if (
      ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password
    ) {
      return link
    }
  } catch {
    /* URL parsing errors are represented as domain validation failures. */
  }

  throw new BusinessError(
    'Campo inválido: link. Use HTTP/HTTPS sem credenciais.',
  )
}

export { objectInput, textField, enumField, httpLink }
