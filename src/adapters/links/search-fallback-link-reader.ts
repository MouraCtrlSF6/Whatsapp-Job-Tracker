import type { Clock, LinkReader } from '../../application/ports.js'

import { BusinessError } from '../../domain/errors.js'

import { LinkReadError } from './link-read-error.js'

import { normalizedLink } from './normalized-link.js'

type PageData = Awaited<ReturnType<LinkReader['read']>>

interface CacheEntry {
  expiresAt: number
  page?: PageData
  error?: BusinessError
}

class SearchFallbackLinkReader implements LinkReader {
  private cache = new Map<string, CacheEntry>()

  private active = new Map<string, Promise<PageData>>()

  constructor(
    private dependencies: {
      direct: LinkReader
      search: LinkReader
      clock: Clock
    },
  ) {}

  forMessage(): LinkReader {
    const attempts = new Map<string, Promise<PageData>>()

    return {
      read: (link) => {
        const key = normalizedLink(link)

        const previous = attempts.get(key)

        if (previous) {
          return previous.then((page) => structuredClone(page))
        }

        const pending = this.read(key)

        attempts.set(key, pending)

        return pending.then((page) => structuredClone(page))
      },
    }
  }

  async read(link: string): Promise<PageData> {
    const key = normalizedLink(link)

    const active = this.active.get(key)

    if (active) {
      return structuredClone(await active)
    }

    const operation = this.readPage(key)

    this.active.set(key, operation)

    try {
      return structuredClone(await operation)
    } finally {
      this.active.delete(key)
    }
  }

  private async readPage(link: string): Promise<PageData> {
    // Always run the direct reader's current URL/DNS/redirect checks, even for cached searches.
    try {
      return await this.dependencies.direct.read(link)
    } catch (error) {
      if (!(error instanceof LinkReadError) || !error.allowsSearch) {
        throw error
      }
    }

    const cached = this.cache.get(link)

    if (cached && cached.expiresAt > this.dependencies.clock.now()) {
      this.cache.delete(link)
      this.cache.set(link, cached)

      if (cached.error) {
        throw cached.error
      }

      return cached.page!
    }

    this.cache.delete(link)

    try {
      const page = await this.dependencies.search.read(link)

      this.remember(link, {
        page,
        expiresAt: this.dependencies.clock.now() + 15 * 60000,
      })

      return page
    } catch (error) {
      const failure =
        error instanceof BusinessError
          ? error
          : new BusinessError(
            'A leitura direta falhou e a busca está indisponível. Envie os dados da vaga por texto.',
          )

      this.remember(link, {
        error: failure,
        expiresAt: this.dependencies.clock.now() + 5 * 60000,
      })

      throw failure
    }
  }

  private remember(link: string, entry: CacheEntry): void {
    this.cache.delete(link)
    this.cache.set(link, entry)

    while (this.cache.size > 100) {
      this.cache.delete(this.cache.keys().next().value!)
    }
  }
}

export { SearchFallbackLinkReader }
