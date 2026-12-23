import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CacheKeyReferenceLookup,
  type ICacheKeyReference,
} from '../../../../src/infrastructure/repositories/cache/cache-key-reference-lookup.js'
import { CacheConflictError } from '../../../../src/infrastructure/services/cache/errors/cache-conflict-error.js'
import { CacheEntryNotFoundError } from '../../../../src/infrastructure/services/cache/errors/cache-entry-not-found-error.js'
import type { ICacheEntry } from '../../../../src/infrastructure/services/cache/icache-entry.js'
import type { ICacheService } from '../../../../src/infrastructure/services/cache/icache-service.js'

vi.mock('node:timers/promises', () => ({
  setTimeout: (duration: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, duration)),
}))

const KEY = 'lookup'
const TTL = 10
const REFERENCE: ICacheKeyReference = {
  id: 'record-id',
  scope: 'conversation-scope',
  expiresAt: 10_000,
}
const CURRENT = {
  version: 'version-1',
  value: [REFERENCE],
}

function createCache() {
  const read = vi.fn<ICacheService['get']>().mockResolvedValue(CURRENT)

  return {
    read,
    get: <T>(key: string) => read(key) as Promise<ICacheEntry<T> | undefined>,
    add: vi.fn<ICacheService['add']>().mockResolvedValue(false),
    save: vi.fn<ICacheService['save']>(),
    remove: vi.fn<ICacheService['remove']>(),
  }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('CacheKeyReferenceLookup', () => {
  it.each([CacheConflictError, CacheEntryNotFoundError])(
    'limits lookup writes after %p to three attempts spaced by two seconds',
    async (ErrorType) => {
      vi.useFakeTimers({ now: 0 })

      const cache = createCache()
      const attemptedAt: number[] = []

      cache.save.mockImplementation(async () => {
        attemptedAt.push(Date.now())
        throw new ErrorType()
      })

      const lookup = new CacheKeyReferenceLookup(cache, TTL)
      const rejected = expect(
        lookup.publish(KEY, REFERENCE),
      ).rejects.toBeInstanceOf(CacheConflictError)

      await vi.advanceTimersByTimeAsync(4_000)
      await rejected

      expect(attemptedAt).toEqual([0, 2_000, 4_000])
      expect(cache.read).toHaveBeenCalledTimes(3)
      expect(vi.getTimerCount()).toBe(0)
    },
  )

  it('shares the write budget across conditional insertions and updates', async () => {
    vi.useFakeTimers({ now: 0 })

    const cache = createCache()

    cache.read.mockResolvedValueOnce(undefined)
    cache.add.mockImplementationOnce(async (_key, _value, _ttl, budget) => {
      budget!.remaining -= 2

      return false
    })
    cache.save.mockImplementationOnce(
      async (_key, _value, _version, _ttl, budget) => {
        expect(budget!.remaining).toBe(1)
        budget!.remaining -= 1

        throw new CacheConflictError()
      },
    )

    const lookup = new CacheKeyReferenceLookup(cache, TTL)
    const rejected = expect(
      lookup.publish(KEY, REFERENCE),
    ).rejects.toBeInstanceOf(CacheConflictError)

    await vi.advanceTimersByTimeAsync(2_000)
    await rejected

    expect(cache.read).toHaveBeenCalledTimes(2)
    expect(cache.add).toHaveBeenCalledTimes(1)
    expect(cache.save).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not retry pruning when another writer changed the lookup', async () => {
    const cache = createCache()
    const lookup = new CacheKeyReferenceLookup(cache, TTL)

    cache.save.mockRejectedValueOnce(new CacheConflictError())

    await lookup.prune(KEY, CURRENT, [])

    expect(cache.save).toHaveBeenCalledExactlyOnceWith(
      KEY,
      [],
      CURRENT.version,
      TTL,
      undefined,
    )
    expect(cache.read).not.toHaveBeenCalled()
  })
})
