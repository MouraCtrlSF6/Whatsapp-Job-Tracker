import { randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { MemcacheClient } from 'memcache-client'
import { CacheConflictError } from './errors/cache-conflict-error.js'
import { CacheEntryNotFoundError } from './errors/cache-entry-not-found-error.js'
import { CacheUnavailableError } from './errors/cache-unavailable-error.js'
import { CacheUnknownResultError } from './errors/cache-unknown-result-error.js'
import type { ICacheEntry } from './icache-entry.js'
import type { ICacheRecord } from './icache-record.js'
import { ICacheService, type ICacheWriteBudget } from './icache-service.js'

const MAX_ATTEMPTS = 3
const RETRY_DELAY_MS = 2_000

enum MemcachedResponse {
  Exists = 'EXISTS',
  NotFound = 'NOT_FOUND',
  NotStored = 'NOT_STORED',
}

class MemcachedService extends ICacheService {
  private readonly _client: MemcacheClient
  private _isClosed = false

  public constructor(
    host: string,
    port: number,
    private readonly _timeoutMs: number,
  ) {
    super()

    this._client = new MemcacheClient({
      // The client's single-server path keeps the server and never replays a command.
      server: `${host}:${port}`,
      cmdTimeout: _timeoutMs,
      connectTimeout: _timeoutMs,
    })
  }

  public async get<T>(key: string): Promise<ICacheEntry<T> | undefined> {
    const entry = await this.getRecord<T>(key)

    if (entry === undefined) {
      return undefined
    }

    return {
      value: entry.value.value,
      version: entry.version,
    }
  }

  public async add<T>(
    key: string,
    value: T,
    ttl: number,
    budget: ICacheWriteBudget = { remaining: MAX_ATTEMPTS },
  ): Promise<boolean> {
    const record: ICacheRecord<T> = {
      operationId: randomUUID(),
      value,
    }

    for (
      let attempt = 1;
      attempt <= MAX_ATTEMPTS && budget.remaining > 0;
      attempt++
    ) {
      try {
        await this.runCommand(() => {
          budget.remaining--

          return this._client.add(key, { ...record }, { lifetime: ttl })
        })

        return true
      } catch (error) {
        if (
          error instanceof Error &&
          error.message === MemcachedResponse.NotStored
        ) {
          return false
        }

        const current = await this.verify<T>(key)

        if (current?.value.operationId === record.operationId) {
          return true
        }

        if (current !== undefined || !this.isConnectionFailure(error)) {
          throw new CacheUnknownResultError()
        }

        await this.waitToWrite(attempt, budget)
      }
    }

    throw new CacheUnavailableError()
  }

  public async save<T>(
    key: string,
    value: T,
    version: string,
    ttl: number,
    budget: ICacheWriteBudget = { remaining: MAX_ATTEMPTS },
  ): Promise<void> {
    const record: ICacheRecord<T> = {
      operationId: randomUUID(),
      value,
    }

    for (
      let attempt = 1;
      attempt <= MAX_ATTEMPTS && budget.remaining > 0;
      attempt++
    ) {
      try {
        await this.runCommand(() => {
          budget.remaining--

          return this._client.cas(
            key,
            { ...record },
            {
              casUniq: version,
              lifetime: ttl,
            },
          )
        })

        return
      } catch (error) {
        if (
          error instanceof Error &&
          error.message === MemcachedResponse.Exists
        ) {
          throw new CacheConflictError()
        }

        if (
          error instanceof Error &&
          error.message === MemcachedResponse.NotFound
        ) {
          throw new CacheEntryNotFoundError()
        }

        const current = await this.verify<T>(key)

        if (current?.value.operationId === record.operationId) {
          return
        }

        if (current?.version !== version) {
          throw new CacheUnknownResultError()
        }

        await this.waitToWrite(attempt, budget)
      }
    }

    throw new CacheUnavailableError()
  }

  public async remove(key: string): Promise<void> {
    try {
      await this.runCommand(() => this._client.delete(key))
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === MemcachedResponse.NotFound
      ) {
        return
      }

      if ((await this.verify(key)) !== undefined) {
        throw new CacheUnknownResultError()
      }
    }
  }

  public close(): void {
    this._isClosed = true
    this._client.shutdown()
  }

  private async getRecord<T>(
    key: string,
  ): Promise<ICacheEntry<ICacheRecord<T>> | undefined> {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        const entry = await this.runCommand(() =>
          this._client.gets<ICacheRecord<T>>(key),
        )

        if (entry === undefined) {
          return undefined
        }

        if (typeof entry.casUniq !== 'string') {
          throw new CacheUnavailableError()
        }

        return {
          value: entry.value,
          version: entry.casUniq,
        }
      } catch {
        if (attempt === MAX_ATTEMPTS) {
          break
        }

        await wait(RETRY_DELAY_MS)
      }
    }

    throw new CacheUnavailableError()
  }

  private async verify<T>(
    key: string,
  ): Promise<ICacheEntry<ICacheRecord<T>> | undefined> {
    try {
      return await this.getRecord<T>(key)
    } catch {
      throw new CacheUnknownResultError()
    }
  }

  private async waitToWrite(
    attempt: number,
    budget: ICacheWriteBudget,
  ): Promise<void> {
    if (attempt < MAX_ATTEMPTS && budget.remaining > 0) {
      await wait(RETRY_DELAY_MS)
    }
  }

  private isConnectionFailure(error: unknown): boolean {
    return (
      error instanceof Error &&
      'connecting' in error &&
      error.connecting === true
    )
  }

  private async runCommand<T>(command: () => Promise<T>): Promise<T> {
    if (this._isClosed) {
      throw new CacheUnavailableError()
    }

    let timeout: NodeJS.Timeout | undefined

    try {
      const deadline = new Promise<never>((_, reject) => {
        timeout = setTimeout(() => {
          reject(new CacheUnavailableError())
          this._client.shutdown()
        }, this._timeoutMs)
      })

      return await Promise.race([command(), deadline])
    } finally {
      clearTimeout(timeout)
    }
  }
}

export { MemcachedService }
