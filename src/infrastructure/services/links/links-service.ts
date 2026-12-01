import type { Clock } from '../../../shared-kernel/contracts/clock.js'
import type { LinkReader } from './link-reader.js'

import { BusinessError } from '../../../domain/errors.js'

import { LinkReadError } from './link-read-error.js'

import { normalizedLink } from './normalized-link.js'

type PageData = Awaited<ReturnType<LinkReader['read']>>

interface CacheEntry {
  expiresAt: number
  page?: PageData
  error?: BusinessError
}

class LinksService implements LinkReader {
  private readonly _cache = new Map<string, CacheEntry>()

  private readonly _active = new Map<string, Promise<PageData>>()

  constructor(
    private readonly _directReader: LinkReader,
    private readonly _searchReader: LinkReader | undefined,
    private readonly _clock: Clock,
  ) {}

  forMessage(): LinkReader {
    const attempts = new Map<string, Promise<PageData>>()

    return {
      read: (link) => this.readForMessage(link, attempts),
    }
  }

  private readForMessage(
    link: string,
    attempts: Map<string, Promise<PageData>>,
  ): Promise<PageData> {
    const key = normalizedLink(link)

    const previous = attempts.get(key)

    if (previous) {
      return previous.then((page) => structuredClone(page))
    }

    const pending = this.read(key)

    attempts.set(key, pending)

    return pending.then((page) => structuredClone(page))
  }

  async read(link: string): Promise<PageData> {
    const key = normalizedLink(link)

    const active = this._active.get(key)

    if (active) {
      return structuredClone(await active)
    }

    const operation = this.readPage(key)

    this._active.set(key, operation)

    try {
      return structuredClone(await operation)
    } finally {
      this._active.delete(key)
    }
  }

  private async readPage(link: string): Promise<PageData> {
    // Always run the direct reader's current URL/DNS/redirect checks, even for cached searches.
    try {
      return await this._directReader.read(link)
    } catch (error) {
      return this.searchAfterFailure(error, link)
    }
  }

  private searchAfterFailure(error: unknown, link: string): Promise<PageData> {
    if (!this.canSearch(error)) {
      throw error
    }

    if (!this._searchReader) {
      throw error
    }

    return this.readSearch(link, this._searchReader)
  }

  private canSearch(error: unknown): boolean {
    return error instanceof LinkReadError && error.allowsSearch
  }

  private async readSearch(
    link: string,
    searchReader: LinkReader,
  ): Promise<PageData> {
    const cached = this.cachedEntry(link)

    if (cached) {
      if (cached.error) {
        throw cached.error
      }

      return cached.page!
    }

    return this.searchAndRemember(link, searchReader)
  }

  private cachedEntry(link: string): CacheEntry | undefined {
    const cached = this._cache.get(link)

    this._cache.delete(link)

    if (!cached || cached.expiresAt <= this._clock.now()) {
      return undefined
    }

    this._cache.set(link, cached)

    return cached
  }

  private async searchAndRemember(
    link: string,
    searchReader: LinkReader,
  ): Promise<PageData> {
    try {
      const page = await searchReader.read(link)

      this.remember(link, {
        page,
        expiresAt: this._clock.now() + 15 * 60000,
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
        expiresAt: this._clock.now() + 5 * 60000,
      })

      throw failure
    }
  }

  private remember(link: string, entry: CacheEntry): void {
    this._cache.delete(link)
    this._cache.set(link, entry)

    while (this._cache.size > 100) {
      this._cache.delete(this._cache.keys().next().value!)
    }
  }
}

export { LinksService }
