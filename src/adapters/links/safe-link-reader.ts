import { lookup } from 'node:dns/promises'

import type { LinkReader } from '../../application/ports.js'

import { BusinessError } from '../../domain/errors.js'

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
  signal.throwIfAborted()

  let onAbort: () => void = () => {}

  const aborted = new Promise<never>((_, reject) => {
    onAbort = () =>
      reject(
        new BusinessError(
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

  async read(link: string): Promise<{
    url: string
    text: string
  }> {
    let url = new URL(httpLink(link))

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
        }
      }

      if (!page.location || redirect === 3) {
        throw new BusinessError(
          'Redirecionamentos demais. Envie os dados por texto.',
        )
      }

      url = new URL(page.location, url)
    }

    throw new BusinessError('Não consegui ler o link.')
  }

  private validatePage(page: {
    status: number
    contentType: string
    body: string
  }): void {
    if (
      page.status !== 200 ||
      !/^(text\/html|application\/xhtml\+xml)(;|$)/i.test(page.contentType)
    ) {
      throw new BusinessError(
        'Página bloqueada ou formato não suportado. Envie os dados por texto.',
      )
    }

    if (Buffer.byteLength(page.body) > MAX_PAGE_BYTES) {
      throw new BusinessError('Página muito grande.')
    }
  }
}

export { SafeLinkReader }

export type { PageFetcher } from './page-fetcher.js'
