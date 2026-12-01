import type { LinkReader } from './link-reader.js'
import { lookup } from 'node:dns/promises'

import {
  LinkReadError,
  LinkReadFailure,
  httpFailure,
  classifyReadError,
} from './link-read-error.js'

import { httpLink } from '../../../domain/validation.js'

import { resolvePublic, type AddressResolver } from './public-address.js'

import {
  fetchPage,
  MAX_PAGE_BYTES,
  REDIRECT_STATUSES,
  type PageFetcher,
} from './page-fetcher.js'

import { pageFromHtml } from './adapters/page-from-html.js'

function ensureNotAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new LinkReadError(
      LinkReadFailure.Timeout,
      'Tempo de leitura esgotado. Envie os dados por texto.',
    )
  }
}

async function withTimeout<T>(
  operation: Promise<T>,
  signal: AbortSignal,
): Promise<T> {
  ensureNotAborted(signal)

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
      { once: true }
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
    private readonly _addressResolver: AddressResolver = (host) =>
      lookup(host, { all: true }),
    private readonly _pageFetcher: PageFetcher = fetchPage,
  ) {}

  async read(link: string): ReturnType<LinkReader['read']> {
    try {
      return await this.readPage(link)
    } catch (error) {
      throw classifyReadError(error)
    }
  }

  private async readPage(link: string): ReturnType<LinkReader['read']> {
    const url = this.parseUrl(link)

    return this.followRedirects(url, AbortSignal.timeout(12000))
  }

  private parseUrl(link: string): URL {
    try {
      return new URL(httpLink(link))
    } catch {
      throw new LinkReadError(
        LinkReadFailure.InvalidUrl,
        'Link inválido. Use HTTP/HTTPS público sem credenciais.',
      )
    }
  }

  private async followRedirects(
    initialUrl: URL,
    signal: AbortSignal,
  ): ReturnType<LinkReader['read']> {
    let url = initialUrl

    for (let redirect = 0; redirect <= 3; redirect++) {
      const page = await this.fetchPublicPage(url, signal)

      if (!REDIRECT_STATUSES.includes(page.status)) {
        this.validatePage(page)

        return pageFromHtml(url, page.body)
      }

      url = this.redirectUrl(
        page.location,
        url,
        redirect
      )
    }

    throw new LinkReadError(
      LinkReadFailure.Unavailable,
      'Não consegui ler o link.',
    )
  }

  private async fetchPublicPage(url: URL, signal: AbortSignal) {
    const address = await withTimeout(
      resolvePublic(url, this._addressResolver),
      signal,
    )

    return withTimeout(this._pageFetcher(
      url,
      address,
      signal
    ), signal)
  }

  private redirectUrl(
    location: string | undefined,
    current: URL,
    count: number,
  ): URL {
    if (!location || count === 3) {
      throw new LinkReadError(
        LinkReadFailure.Redirects,
        'Redirecionamentos demais. Envie os dados por texto.',
      )
    }

    return this.resolveRedirect(location, current)
  }

  private resolveRedirect(location: string, current: URL): URL {
    try {
      return new URL(location, current)
    } catch {
      throw new LinkReadError(
        LinkReadFailure.Redirects,
        'Redirecionamento inválido. Envie os dados por texto.',
      )
    }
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
