import { setTimeout as wait } from 'node:timers/promises'
import { CacheConflictError } from '../../services/cache/errors/cache-conflict-error.js'
import { CacheEntryNotFoundError } from '../../services/cache/errors/cache-entry-not-found-error.js'
import type { ICacheEntry } from '../../services/cache/icache-entry.js'
import type {
  ICacheService,
  ICacheWriteBudget,
} from '../../services/cache/icache-service.js'

const MAX_ATTEMPTS = 3
const RETRY_DELAY_MS = 2_000

interface ICacheKeyReference {
  readonly id: string
  readonly scope: string
  readonly expiresAt: number
}

class CacheKeyReferenceLookup {
  public constructor(
    private readonly _cache: ICacheService,
    private readonly _ttl: number,
  ) {}

  public async find(
    key: string,
  ): Promise<ICacheEntry<ICacheKeyReference[]> | undefined> {
    return this._cache.get<ICacheKeyReference[]>(key)
  }

  public async publish(
    key: string,
    reference: ICacheKeyReference,
  ): Promise<void> {
    const budget: ICacheWriteBudget = { remaining: MAX_ATTEMPTS }

    for (
      let attempt = 0;
      attempt < MAX_ATTEMPTS && budget.remaining > 0;
      attempt += 1
    ) {
      if (attempt > 0) {
        await wait(RETRY_DELAY_MS)
      }

      if (await this.tryPublish(key, reference, budget)) {
        return
      }
    }

    throw new CacheConflictError()
  }

  public async prune(
    key: string,
    current: ICacheEntry<ICacheKeyReference[]>,
    references: ICacheKeyReference[],
  ): Promise<void> {
    if (current.value.length !== references.length) {
      // A changed lookup may already contain a fresh reference for this record.
      await this.trySave(key, references, current.version)
    }
  }

  private async tryPublish(
    key: string,
    reference: ICacheKeyReference,
    budget: ICacheWriteBudget,
  ): Promise<boolean> {
    const current = await this.find(key)

    if (!current) {
      return this._cache.add(key, [reference], this._ttl, budget)
    }

    const now = Date.now()
    const references = current.value.filter(
      (entry) =>
        entry.expiresAt > now &&
        (entry.id !== reference.id || entry.scope !== reference.scope),
    )
    const existing = current.value.find(
      (entry) => entry.id === reference.id && entry.scope === reference.scope,
    )

    references.push(
      existing && existing.expiresAt > reference.expiresAt
        ? existing
        : reference,
    )

    return this.trySave(key, references, current.version, budget)
  }

  private async trySave(
    key: string,
    references: ICacheKeyReference[],
    version: string,
    budget?: ICacheWriteBudget,
  ): Promise<boolean> {
    try {
      await this._cache.save(key, references, version, this._ttl, budget)

      return true
    } catch (error) {
      if (
        error instanceof CacheConflictError ||
        error instanceof CacheEntryNotFoundError
      ) {
        return false
      }

      throw error
    }
  }
}

export { CacheKeyReferenceLookup }

export type { ICacheKeyReference }
