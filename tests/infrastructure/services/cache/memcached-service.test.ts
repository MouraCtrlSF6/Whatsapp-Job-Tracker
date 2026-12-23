import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CacheConflictError } from '../../../../src/infrastructure/services/cache/errors/cache-conflict-error.js'
import { CacheEntryNotFoundError } from '../../../../src/infrastructure/services/cache/errors/cache-entry-not-found-error.js'
import { CacheUnavailableError } from '../../../../src/infrastructure/services/cache/errors/cache-unavailable-error.js'
import { CacheUnknownResultError } from '../../../../src/infrastructure/services/cache/errors/cache-unknown-result-error.js'
import type { ICacheRecord } from '../../../../src/infrastructure/services/cache/icache-record.js'
import { MemcachedService } from '../../../../src/infrastructure/services/cache/memcached-service.js'

const client = vi.hoisted(() => ({
  gets: vi.fn(),
  add: vi.fn(),
  cas: vi.fn(),
  delete: vi.fn(),
  shutdown: vi.fn(),
}))

vi.mock('memcache-client', () => ({
  MemcacheClient: class {
    public gets = client.gets
    public add = client.add
    public cas = client.cas
    public delete = client.delete
    public shutdown = client.shutdown
  },
}))

vi.mock('node:timers/promises', () => ({
  setTimeout: (duration: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, duration)),
}))

const KEY = 'scope:proposals:opaque'
const CAS_VERSION = '18446744073709551615'
const TTL = 900

function createReply(value: string, operationId = 'previous') {
  return {
    value: {
      operationId,
      value,
    },
    casUniq: CAS_VERSION,
  }
}

describe('MemcachedService', () => {
  let cache: MemcachedService

  beforeEach(() => {
    vi.resetAllMocks()
    vi.useFakeTimers({ now: 0 })

    cache = new MemcachedService('cache', 11211, 3_000)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns the value and version without truncating the CAS identifier', async () => {
    client.gets.mockResolvedValue(createReply('original'))

    await expect(cache.get(KEY)).resolves.toEqual({
      value: 'original',
      version: CAS_VERSION,
    })
  })

  it('returns an absent entry without another read', async () => {
    client.gets.mockResolvedValue(undefined)

    await expect(cache.get(KEY)).resolves.toBeUndefined()
    expect(client.gets).toHaveBeenCalledTimes(1)
  })

  it('spaces three failed reads by two seconds and returns a sanitized error', async () => {
    client.gets.mockImplementation(async () => {
      throw new Error(KEY)
    })

    const result = expect(cache.get(KEY)).rejects.toBeInstanceOf(
      CacheUnavailableError,
    )

    await vi.runAllTimersAsync()
    await result

    expect(client.gets).toHaveBeenCalledTimes(3)
    expect(Date.now()).toBe(4_000)
  })

  it('returns false for an add rejected by the server as a duplicate', async () => {
    client.add.mockRejectedValue(new Error('NOT_STORED'))

    await expect(cache.add(KEY, 'new', TTL)).resolves.toBe(false)

    expect(client.gets).not.toHaveBeenCalled()
  })

  it('confirms an add through its persisted operation identifier', async () => {
    client.add.mockRejectedValue(new Error('response lost'))
    client.gets.mockImplementation(async () => {
      const [, record] = client.add.mock.calls[0] as [
        string,
        ICacheRecord<string>,
      ]

      return createReply(record.value, record.operationId)
    })

    await expect(cache.add(KEY, 'new', TTL)).resolves.toBe(true)

    expect(client.add).toHaveBeenCalledWith(
      KEY,
      expect.objectContaining({ value: 'new' }),
      { lifetime: TTL },
    )
    expect(client.add).toHaveBeenCalledTimes(1)
    expect(Date.now()).toBe(0)
  })

  it('does not repeat an add after timing out and observing an absent key', async () => {
    client.add.mockImplementation(() => new Promise(() => undefined))
    client.gets.mockResolvedValue(undefined)

    const result = expect(cache.add(KEY, 'new', TTL)).rejects.toBeInstanceOf(
      CacheUnknownResultError,
    )

    await vi.runAllTimersAsync()
    await result

    expect(client.add).toHaveBeenCalledTimes(1)
    expect(client.gets).toHaveBeenCalledTimes(1)
    expect(client.shutdown).toHaveBeenCalledTimes(1)
    expect(Date.now()).toBe(3_000)
  })

  it('retries an add when the connection failed before sending and the entry is absent', async () => {
    client.add.mockRejectedValueOnce(
      Object.assign(new Error('connect failed'), { connecting: true }),
    )
    client.add.mockResolvedValueOnce(['STORED'])
    client.gets.mockResolvedValue(undefined)

    const result = expect(cache.add(KEY, 'new', TTL)).resolves.toBe(true)

    await vi.runAllTimersAsync()
    await result

    expect(client.add).toHaveBeenCalledTimes(2)
    expect(client.add.mock.calls[1]).toEqual(client.add.mock.calls[0])
    expect(client.gets).toHaveBeenCalledTimes(1)
    expect(Date.now()).toBe(2_000)
  })

  it('shares the write budget between an add conflict and CAS retries', async () => {
    const budget = { remaining: 3 }

    client.add.mockRejectedValue(new Error('NOT_STORED'))
    client.cas.mockRejectedValue(new Error('response lost'))
    client.gets.mockResolvedValue(createReply('original'))

    await expect(cache.add(KEY, 'new', TTL, budget)).resolves.toBe(false)

    const result = expect(
      cache.save(KEY, 'new', CAS_VERSION, TTL, budget),
    ).rejects.toBeInstanceOf(CacheUnavailableError)

    await vi.runAllTimersAsync()
    await result

    expect(client.add).toHaveBeenCalledTimes(1)
    expect(client.cas).toHaveBeenCalledTimes(2)
    expect(client.gets).toHaveBeenCalledTimes(2)
    expect(budget.remaining).toBe(0)
    expect(Date.now()).toBe(2_000)
  })

  it('verifies an add after its last write and refuses a new write with the exhausted budget', async () => {
    const budget = { remaining: 1 }

    client.add.mockRejectedValue(new Error('response lost'))
    client.gets.mockImplementation(async () => {
      const [, record] = client.add.mock.calls[0] as [
        string,
        ICacheRecord<string>,
      ]

      return createReply(record.value, record.operationId)
    })

    await expect(cache.add(KEY, 'new', TTL, budget)).resolves.toBe(true)
    await expect(
      cache.save(KEY, 'next', CAS_VERSION, TTL, budget),
    ).rejects.toBeInstanceOf(CacheUnavailableError)

    expect(client.add).toHaveBeenCalledTimes(1)
    expect(client.cas).not.toHaveBeenCalled()
    expect(client.gets).toHaveBeenCalledTimes(1)
    expect(budget.remaining).toBe(0)
    expect(Date.now()).toBe(0)
  })

  it.each([
    ['EXISTS', CacheConflictError],
    ['NOT_FOUND', CacheEntryNotFoundError],
  ])(
    'maps the CAS response %s and does not repeat it',
    async (response, error) => {
      client.cas.mockRejectedValue(new Error(response))

      await expect(
        cache.save(KEY, 'new', CAS_VERSION, TTL),
      ).rejects.toBeInstanceOf(error)

      expect(client.cas).toHaveBeenCalledWith(
        KEY,
        expect.objectContaining({ value: 'new' }),
        {
          casUniq: CAS_VERSION,
          lifetime: TTL,
        },
      )
      expect(client.cas).toHaveBeenCalledTimes(1)
      expect(client.gets).not.toHaveBeenCalled()
    },
  )

  it('verifies the third CAS attempt and reuses the same version, TTL, and operation identifier', async () => {
    client.cas.mockRejectedValue(new Error('response lost'))
    client.gets.mockResolvedValueOnce(createReply('original'))
    client.gets.mockResolvedValueOnce(createReply('original'))
    client.gets.mockRejectedValueOnce(new Error('timeout'))
    client.gets.mockRejectedValueOnce(new Error('timeout'))
    client.gets.mockImplementationOnce(async () => {
      const [, record] = client.cas.mock.calls[2] as [
        string,
        ICacheRecord<string>,
      ]

      return createReply(record.value, record.operationId)
    })

    const result = expect(
      cache.save(KEY, 'new', CAS_VERSION, TTL),
    ).resolves.toBeUndefined()

    await vi.runAllTimersAsync()
    await result

    expect(client.cas).toHaveBeenCalledTimes(3)
    expect(client.cas.mock.calls[1]).toEqual(client.cas.mock.calls[0])
    expect(client.cas.mock.calls[2]).toEqual(client.cas.mock.calls[0])
    expect(client.gets).toHaveBeenCalledTimes(5)
    expect(Date.now()).toBe(8_000)
  })

  it('does not repeat an uncertain CAS when the version changed despite equal values', async () => {
    client.cas.mockRejectedValue(new Error('response lost'))
    client.gets.mockResolvedValue({
      ...createReply('new', 'another-writer'),
      casUniq: '42',
    })

    await expect(
      cache.save(KEY, 'new', CAS_VERSION, TTL),
    ).rejects.toBeInstanceOf(CacheUnknownResultError)

    expect(client.cas).toHaveBeenCalledTimes(1)
  })

  it('does not repeat a write when three verification reads fail', async () => {
    client.cas.mockRejectedValue(new Error('response lost'))
    client.gets.mockRejectedValue(new Error('timeout'))

    const result = expect(
      cache.save(KEY, 'new', CAS_VERSION, TTL),
    ).rejects.toBeInstanceOf(CacheUnknownResultError)

    await vi.runAllTimersAsync()
    await result

    expect(client.cas).toHaveBeenCalledTimes(1)
    expect(client.gets).toHaveBeenCalledTimes(3)
  })

  it('treats deletion of a missing key as completed', async () => {
    client.delete.mockRejectedValue(new Error('NOT_FOUND'))

    await expect(cache.remove(KEY)).resolves.toBeUndefined()

    expect(client.delete).toHaveBeenCalledTimes(1)
    expect(client.gets).not.toHaveBeenCalled()
  })

  it('confirms a deletion when its response is lost and the entry is absent', async () => {
    client.delete.mockRejectedValue(new Error('response lost'))
    client.gets.mockResolvedValue(undefined)

    await expect(cache.remove(KEY)).resolves.toBeUndefined()

    expect(client.delete).toHaveBeenCalledTimes(1)
    expect(client.gets).toHaveBeenCalledTimes(1)
  })

  it('does not repeat an uncertain deletion when the entry exists', async () => {
    client.delete.mockRejectedValue(new Error('response lost'))
    client.gets.mockResolvedValue(createReply('might be another writer'))

    await expect(cache.remove(KEY)).rejects.toBeInstanceOf(
      CacheUnknownResultError,
    )

    expect(client.delete).toHaveBeenCalledTimes(1)
    expect(client.gets).toHaveBeenCalledTimes(1)
  })

  it('closes the Memcached client', () => {
    cache.close()

    expect(client.shutdown).toHaveBeenCalledTimes(1)
  })
})
