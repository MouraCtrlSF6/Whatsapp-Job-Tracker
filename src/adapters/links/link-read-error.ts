import { BusinessError } from '../../domain/errors.js'

enum LinkReadFailure {
  Blocked = 'blocked',
  RateLimited = 'rate_limited',
  Server = 'server',
  Timeout = 'timeout',
  Connection = 'connection',
  Security = 'security',
  InvalidUrl = 'invalid_url',
  Certificate = 'certificate',
  TooLarge = 'too_large',
  UnsupportedFormat = 'unsupported_format',
  Http = 'http',
  Redirects = 'redirects',
  Unavailable = 'unavailable',
}

class LinkReadError extends BusinessError {
  constructor(
    readonly reason: LinkReadFailure,
    message: string,
  ) {
    super(message)
    this.name = 'LinkReadError'
  }

  get allowsSearch(): boolean {
    return [
      LinkReadFailure.Blocked,
      LinkReadFailure.RateLimited,
      LinkReadFailure.Server,
      LinkReadFailure.Timeout,
      LinkReadFailure.Connection,
    ].includes(this.reason)
  }
}

function httpFailure(status: number): LinkReadError {
  const reason =
    status === 403
      ? LinkReadFailure.Blocked
      : status === 429
        ? LinkReadFailure.RateLimited
        : status >= 500 && status <= 599
          ? LinkReadFailure.Server
          : LinkReadFailure.Http

  return new LinkReadError(
    reason,
    `Página indisponível (HTTP ${status}). Envie os dados por texto.`,
  )
}

function classifyReadError(error: unknown): LinkReadError {
  if (error instanceof LinkReadError) {
    return error
  }

  const code = (error as { code?: string } | null)?.code

  if (code && /CERT|TLS|SSL|SELF_SIGNED|UNABLE_TO_VERIFY/.test(code)) {
    return new LinkReadError(
      LinkReadFailure.Certificate,
      'Não foi possível validar o certificado da página. Envie os dados por texto.',
    )
  }

  if (
    (error as Error | null)?.name === 'AbortError' ||
    (error as Error | null)?.name === 'TimeoutError' ||
    code === 'ETIMEDOUT'
  ) {
    return new LinkReadError(
      LinkReadFailure.Timeout,
      'Tempo de leitura esgotado. Envie os dados por texto.',
    )
  }

  if (
    code &&
    [
      'ECONNRESET',
      'ECONNREFUSED',
      'EPIPE',
      'EAI_AGAIN',
      'ENETUNREACH',
      'EHOSTUNREACH',
    ].includes(code)
  ) {
    return new LinkReadError(
      LinkReadFailure.Connection,
      'Falha temporária ao conectar à página. Envie os dados por texto.',
    )
  }

  return new LinkReadError(
    LinkReadFailure.Unavailable,
    'Não consegui ler a página. Envie os dados por texto.',
  )
}

export { LinkReadError, LinkReadFailure, httpFailure, classifyReadError }
