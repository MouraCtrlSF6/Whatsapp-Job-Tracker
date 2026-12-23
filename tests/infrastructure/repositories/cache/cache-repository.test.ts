import { afterEach, describe, expect, it, vi } from 'vitest'
import { CacheRepository } from '../../../../src/infrastructure/repositories/cache/cache-repository.js'
import { CacheConflictError } from '../../../../src/infrastructure/services/cache/errors/cache-conflict-error.js'
import { CacheEntryNotFoundError } from '../../../../src/infrastructure/services/cache/errors/cache-entry-not-found-error.js'
import { CacheUnknownResultError } from '../../../../src/infrastructure/services/cache/errors/cache-unknown-result-error.js'
import type { ICacheEntry } from '../../../../src/infrastructure/services/cache/icache-entry.js'
import type { ICacheService } from '../../../../src/infrastructure/services/cache/icache-service.js'

interface IRecord {
  readonly status: string
  readonly jid: string
}

vi.mock('node:timers/promises', () => ({
  setTimeout: (duration: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, duration)),
}))

class MemoryCache implements ICacheService {
  public readonly entries = new Map<
    string,
    ICacheEntry<unknown> & { expiresAt: number }
  >()
  private _version = 0

  public async get<T>(key: string): Promise<ICacheEntry<T> | undefined> {
    const entry = this.getEntry(key)

    if (entry) {
      return {
        value: structuredClone(entry.value) as T,
        version: entry.version,
      }
    }
  }

  public async add<T>(key: string, value: T, ttl: number): Promise<boolean> {
    if (this.getEntry(key)) {
      return false
    }

    this.write(key, value, ttl)

    return true
  }

  public async save<T>(
    key: string,
    value: T,
    version: string,
    ttl: number,
  ): Promise<void> {
    const current = this.getEntry(key)

    if (!current) {
      throw new CacheEntryNotFoundError()
    }

    if (current.version !== version) {
      throw new CacheConflictError()
    }

    this.write(key, value, ttl)
  }

  public async remove(key: string): Promise<void> {
    this.entries.delete(key)
  }

  private getEntry(
    key: string,
  ): (ICacheEntry<unknown> & { expiresAt: number }) | undefined {
    const entry = this.entries.get(key)

    if (entry && entry.expiresAt > Date.now()) {
      return entry
    }
  }

  private write<T>(key: string, value: T, ttl: number): void {
    this._version += 1

    this.entries.set(key, {
      value: structuredClone(value),
      version: String(this._version),
      expiresAt: Date.now() + ttl * 1000,
    })
  }
}

const SCOPE = '555555550001@s.whatsapp.net'
const SECOND_SCOPE = '555555550002@s.whatsapp.net'
const PENDING = {
  status: 'pending',
  jid: SCOPE,
}
const DONE = {
  status: 'done',
  jid: SCOPE,
}

function createRepository(
  cache: MemoryCache,
  scope = SCOPE,
  environment = 'test',
): CacheRepository<IRecord> {
  return new CacheRepository<IRecord>(cache, {
    namespace: 'operations',
    environment,
    scope,
    ttl: 10,
    resolveScope: (record) => record.jid,
    lookups: [
      {
        name: 'by-status',
        resolve: (record) => record.status,
      },
      {
        name: 'active',
        scope: 'global',
        resolve: (record) => (record.status === 'pending' ? 'all' : undefined),
      },
    ],
  })
}

afterEach(() => {
  vi.useRealTimers()
})

describe('CacheRepository', () => {
  it('requires scope resolution for snapshots and allows scoped boolean markers', async () => {
    const cache = new MemoryCache()
    const options = {
      namespace: 'operations',
      environment: 'test',
      scope: SCOPE,
      ttl: 10,
    }

    // @ts-expect-error A snapshot requires a scope resolver.
    const untyped = new CacheRepository<IRecord>(cache, options)

    await expect(untyped.add('id', PENDING)).rejects.toThrow(RangeError)
    expect(cache.entries.size).toBe(0)
    expect(() => {
      // @ts-expect-error Global discovery requires a scope resolver.
      new CacheRepository<IRecord>(cache, { ...options, scope: 'global' })
    }).toThrow(RangeError)

    const markers = new CacheRepository<boolean>(cache, options)

    expect(await markers.add('id', true)).toBe(true)
    expect(await markers.add('id', false)).toBe(false)
    expect(await markers.findById('id')).toMatchObject({ value: true })
    expect(
      await new CacheRepository<boolean>(cache, {
        ...options,
        scope: SECOND_SCOPE,
      }).findById('id'),
    ).toBeUndefined()

    const scoped = createRepository(cache)

    await scoped.add('snapshot', PENDING)
    await expect(untyped.findById('snapshot')).rejects.toBeInstanceOf(
      CacheUnknownResultError,
    )
  })

  it('validates a record conversation on writes and on direct, scoped and global lookup reads', async () => {
    const cache = new MemoryCache()
    const options = {
      namespace: 'operations',
      environment: 'test',
      scope: SCOPE,
      ttl: 10,
      resolveScope: (value: { jid: string }) => value.jid,
      lookups: [
        {
          name: 'active',
          scope: 'global' as const,
          resolve: () => 'all',
        },
        {
          name: 'by-status',
          resolve: () => 'pending',
        },
      ],
    }
    const repository = new CacheRepository(cache, options)
    const discovery = new CacheRepository(cache, {
      ...options,
      scope: 'global',
    })

    await expect(
      repository.add('first', { jid: SECOND_SCOPE }),
    ).rejects.toThrow(RangeError)
    expect(cache.entries.size).toBe(0)
    await repository.add('first', { jid: SCOPE })
    expect(await discovery.findByLookup('active', 'all')).toHaveLength(1)

    const entry = await repository.findById('first')

    await expect(
      repository.save('first', { jid: SECOND_SCOPE }, entry!.version),
    ).rejects.toThrow(RangeError)

    const key = [...cache.entries.keys()].find((key) =>
      key.includes(':record:'),
    )!
    const record = cache.entries.get(key)!

    cache.entries.set(key, { ...record, value: { jid: SECOND_SCOPE } })

    await expect(repository.findById('first')).rejects.toBeInstanceOf(
      CacheUnknownResultError,
    )
    await expect(
      repository.findByLookup('by-status', 'pending'),
    ).rejects.toBeInstanceOf(CacheUnknownResultError)
    await expect(
      discovery.findByLookup('active', 'all'),
    ).rejects.toBeInstanceOf(CacheUnknownResultError)
  })

  it('isolates records and lookups by environment and conversation with explicit discovery', async () => {
    const cache = new MemoryCache()
    const first = createRepository(cache)
    const second = createRepository(cache, SECOND_SCOPE)
    const otherEnvironment = createRepository(cache, SCOPE, 'other')
    const discovery = createRepository(cache, 'global')

    expect(await first.add('same-id', PENDING)).toBe(true)
    expect(await first.add('same-id', DONE)).toBe(false)
    expect(await second.findById('same-id')).toBeUndefined()
    expect(await second.findByLookup('by-status', 'pending')).toEqual([])
    expect(await second.findByLookup('active', 'all')).toEqual([])
    const secondPending = { ...PENDING, jid: SECOND_SCOPE }

    expect(await second.add('same-id', secondPending)).toBe(true)
    expect(await first.findByLookup('by-status', 'pending')).toEqual([
      await first.findById('same-id'),
    ])
    expect(await first.findByLookup('active', 'all')).toEqual([
      await first.findById('same-id'),
    ])
    expect(await second.findByLookup('active', 'all')).toEqual([
      await second.findById('same-id'),
    ])
    expect(await otherEnvironment.findById('same-id')).toBeUndefined()
    expect(await otherEnvironment.findByLookup('active', 'all')).toEqual([])
    expect(await discovery.findByLookup('active', 'all')).toHaveLength(2)
    await expect(
      discovery.findByLookup('by-status', 'pending'),
    ).rejects.toThrow(RangeError)
    await expect(discovery.findById('same-id')).rejects.toThrow(RangeError)
    expect(() => createRepository(cache, 'invalid')).toThrow(RangeError)

    const stored = JSON.stringify({
      keys: [...cache.entries.keys()],
      lookups: [...cache.entries.values()].filter((entry) =>
        Array.isArray(entry.value),
      ),
    })

    expect(stored).not.toContain(SCOPE)
    expect(stored).not.toContain(SECOND_SCOPE)
    expect(stored).not.toContain('same-id')
  })

  it('retries a lookup CAS conflict and preserves the reference published concurrently', async () => {
    vi.useFakeTimers()

    const cache = new MemoryCache()
    const repository = createRepository(cache)

    await repository.add('first', PENDING)

    const save = cache.save.bind(cache)

    vi.spyOn(cache, 'save').mockImplementationOnce(
      async (key, value, version, ttl) => {
        await repository.add('concurrent', PENDING)
        await save(key, value, version, ttl)
      },
    )

    const published = expect(repository.add('second', PENDING)).resolves.toBe(
      true,
    )

    await vi.advanceTimersByTimeAsync(2000)
    await published
    expect(await repository.findByLookup('by-status', 'pending')).toHaveLength(
      3,
    )
  })

  it('rejects a stale record version and prunes references after lookup changes and removal', async () => {
    const cache = new MemoryCache()
    const repository = createRepository(cache)

    await repository.add('first', PENDING)

    const entry = await repository.findById('first')

    await repository.save('first', DONE, entry!.version)
    await expect(
      repository.save('first', PENDING, entry!.version),
    ).rejects.toBeInstanceOf(CacheConflictError)
    expect(await repository.findByLookup('by-status', 'pending')).toEqual([])
    expect(await repository.findByLookup('active', 'all')).toEqual([])
    expect(await repository.findByLookup('by-status', 'done')).toHaveLength(1)

    await repository.remove('first')

    expect(await repository.findByLookup('by-status', 'done')).toEqual([])
    expect(
      [...cache.entries.values()].every(
        (entry) => Array.isArray(entry.value) && entry.value.length === 0,
      ),
    ).toBe(true)
  })

  it('expires each reference independently and renews only the record that was saved', async () => {
    vi.useFakeTimers()

    const cache = new MemoryCache()
    const repository = createRepository(cache)

    await repository.add('first', PENDING)
    await repository.add('second', PENDING)
    vi.advanceTimersByTime(6000)

    const entry = await repository.findById('second')

    await repository.save('second', PENDING, entry!.version)
    vi.advanceTimersByTime(4000)

    expect(await repository.findById('first')).toBeUndefined()
    expect(await repository.findByLookup('by-status', 'pending')).toHaveLength(
      1,
    )
    expect(await repository.findById('second')).toBeDefined()
  })

  it('claims a version with CAS before deleting, keeping the record invisible if deletion fails', async () => {
    const cache = new MemoryCache()
    const repository = createRepository(cache)

    await repository.add('id', PENDING)

    const initial = (await repository.findById('id'))!

    await repository.save('id', DONE, initial.version)
    await expect(
      repository.remove('id', initial.version),
    ).rejects.toBeInstanceOf(CacheConflictError)

    const current = (await repository.findById('id'))!

    expect(current.value).toEqual(DONE)
    vi.spyOn(cache, 'remove').mockRejectedValueOnce(
      new CacheUnknownResultError(),
    )
    await expect(
      repository.remove('id', current.version),
    ).rejects.toBeInstanceOf(CacheUnknownResultError)
    expect(await repository.findById('id')).toBeUndefined()
    expect(await repository.findByLookup('by-status', 'done')).toEqual([])
    await expect(
      repository.save('id', PENDING, current.version),
    ).rejects.toBeInstanceOf(CacheConflictError)
  })

  it('reports uncertainty when a written record cannot be published in a lookup', async () => {
    const cache = new MemoryCache()
    const repository = createRepository(cache)
    const add = cache.add.bind(cache)

    vi.spyOn(cache, 'add').mockImplementation(async (key, value, ttl) => {
      if (key.includes(':index:')) {
        throw new Error('cache unavailable')
      }

      return add(key, value, ttl)
    })

    await expect(repository.add('first', PENDING)).rejects.toBeInstanceOf(
      CacheUnknownResultError,
    )
    expect(await repository.findById('first')).toMatchObject({ value: PENDING })
    expect(await repository.findByLookup('by-status', 'pending')).toEqual([])
  })
})
