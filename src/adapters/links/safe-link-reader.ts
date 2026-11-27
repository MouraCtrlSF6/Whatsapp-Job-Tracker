import { lookup } from 'node:dns/promises'

import type { LinkReader } from '../../application/ports.js'

import { LinkReadMethod } from '../../application/enums.js'

import {
  LinkReadError,
  LinkReadFailure,
  httpFailure,
  classifyReadError,
} from './link-read-error.js'

import { httpLink } from '../../domain/validation.js'

import { resolvePublic, type AddressResolver } from './public-address.js'

import {
  fetchPage,
  MAX_PAGE_BYTES,
  REDIRECT_STATUSES,
  type PageFetcher,
} from './page-fetcher.js'

import { htmlText } from './html-text.js'

async function withTimeout<T>(
  operation: Promise<T>,
  signal: AbortSignal,
): Promise<T> {
  if (signal.aborted) {
    throw new LinkReadError(
      LinkReadFailure.Timeout,
      'Tempo de leitura esgotado. Envie os dados por texto.',
    )
  }

  let onAbort: () => void = () => {}

  const aborted = new Promise<never>((_, reject) => {
    onAbort = () =>
      reject(
        new LinkReadError(
          LinkReadFailure.Timeout,
          'Tempo de leitura esgotado. Envie os dados por texto.',
        ),
      )
    signal.addEventListener(
      'abort',
      onAbort,
      { once: true },
    )
  })

  try {
    return await Promise.race([operation, aborted])
  } finally {
    signal.removeEventListener('abort', onAbort)
  }
}

class SafeLinkReader implements LinkReader {
  constructor(
    private dependencies: {
      resolve: AddressResolver
      fetch: PageFetcher
    } = {
      resolve: (host) => lookup(host, { all: true }),
      fetch: fetchPage,
    },
  ) {}

  async read(link: string): ReturnType<LinkReader['read']> {
    try {
      return await this.readPage(link)
    } catch (error) {
      throw classifyReadError(error)
    }
  }

  private async readPage(link: string): ReturnType<LinkReader['read']> {
    let url: URL

    try {
      url = new URL(httpLink(link))
    } catch {
      throw new LinkReadError(
        LinkReadFailure.InvalidUrl,
        'Link inválido. Use HTTP/HTTPS público sem credenciais.',
      )
    }

    const signal = AbortSignal.timeout(12000)

    for (let redirect = 0; redirect <= 3; redirect++) {
      const address = await withTimeout(
        resolvePublic(url, this.dependencies.resolve),
        signal,
      )

      const page = await withTimeout(
        this.dependencies.fetch(
          url,
          address,
          signal,
        ),
        signal,
      )

      if (!REDIRECT_STATUSES.includes(page.status)) {
        this.validatePage(page)

        return {
          url: url.toString(),
          text: htmlText(page.body),
          method: LinkReadMethod.Direct,
        }
      }

      if (!page.location || redirect === 3) {
        throw new LinkReadError(
          LinkReadFailure.Redirects,
          'Redirecionamentos demais. Envie os dados por texto.',
        )
      }

      try {
        url = new URL(page.location, url)
      } catch {
        throw new LinkReadError(
          LinkReadFailure.Redirects,
          'Redirecionamento inválido. Envie os dados por texto.',
        )
      }
    }

    throw new LinkReadError(
      LinkReadFailure.Unavailable,
      'Não consegui ler o link.',
    )
  }

  private validatePage(page: {
    status: number
    contentType: string
    body: string
  }): void {
    if (page.status !== 200) {
      throw httpFailure(page.status)
    }

    if (!/^(text\/html|application\/xhtml\+xml)(;|$)/i.test(page.contentType)) {
      throw new LinkReadError(
        LinkReadFailure.UnsupportedFormat,
        'Página bloqueada ou formato não suportado. Envie os dados por texto.',
      )
    }

    if (Buffer.byteLength(page.body) > MAX_PAGE_BYTES) {
      throw new LinkReadError(LinkReadFailure.TooLarge, 'Página muito grande.')
    }
  }
}

export { SafeLinkReader }

export type { PageFetcher } from './page-fetcher.js'
