import { CacheUnknownResultError } from '../../services/cache/errors/cache-unknown-result-error.js'
import { CacheEntryNotFoundError } from '../../services/cache/errors/cache-entry-not-found-error.js'
import type { ICacheEntry } from '../../services/cache/icache-entry.js'
import type { ICacheService } from '../../services/cache/icache-service.js'
import {
  CacheKeyReferenceLookup,
  type ICacheKeyReference,
} from './cache-key-reference-lookup.js'
import { CacheKey } from './cache-key.js'
import type { ICacheLookup } from './icache-lookup.js'
import type { ICacheRepositoryOptions } from './icache-repository-options.js'

const MAX_RELATIVE_TTL = 30 * 24 * 60 * 60
const REMOVED = '__cache_repository_removed__'

class CacheRepository<T> {
  private readonly _keys: CacheKey
  private readonly _keyReferenceLookup: CacheKeyReferenceLookup
  private readonly _ttl: number
  private readonly _resolveScope?: (value: T) => string
  private readonly _lookups = new Map<string, ICacheLookup<T>>()

  public constructor(
    private readonly _cache: ICacheService,
    options: ICacheRepositoryOptions<T>,
  ) {
    this._keys = new CacheKey(
      options.environment,
      options.namespace,
      options.scope,
    )

    if (
      !Number.isInteger(options.ttl) ||
      options.ttl < 1 ||
      options.ttl > MAX_RELATIVE_TTL
    ) {
      throw new RangeError('Invalid cache repository TTL')
    }

    this._ttl = options.ttl
    this._keyReferenceLookup = new CacheKeyReferenceLookup(_cache, this._ttl)
    this._resolveScope = options.resolveScope

    if (
      !this._resolveScope &&
      (this._keys.isGlobal || options.lookups?.length)
    ) {
      throw new RangeError('Cache lookup access requires a scope resolver')
    }

    for (const lookup of options.lookups ?? []) {
      if (!lookup.name.trim() || this._lookups.has(lookup.name)) {
        throw new RangeError('Invalid cache lookup definition')
      }

      this._lookups.set(lookup.name, lookup)
    }
  }

  public async findById(id: string): Promise<ICacheEntry<T> | undefined> {
    return this.readRecord(this.getRecordKey(id), this._keys.scope)
  }

  public async findByLookup(
    name: string,
    value: string,
  ): Promise<ICacheEntry<T>[]> {
    const definition = this._lookups.get(name)

    if (!definition || (this._keys.isGlobal && definition.scope !== 'global')) {
      throw new RangeError('Invalid cache lookup for scope')
    }

    const key = this._keys.buildLookupKey(
      name,
      value,
      definition.scope === 'global',
    )
    const current = await this._keyReferenceLookup.find(key)

    if (!current) {
      return []
    }

    const matches: ICacheEntry<T>[] = []
    const references: ICacheKeyReference[] = []

    for (const reference of current.value) {
      if (this.isExpiredOrInvalid(reference)) {
        continue
      }

      if (!this._keys.isGlobal && reference.scope !== this._keys.scope) {
        if (definition.scope === 'global') {
          references.push(reference)
        }

        continue
      }

      const record = await this.readRecord(
        this._keys.buildRecordKey(reference.id, reference.scope),
        reference.scope,
      )

      if (record && definition.resolve(record.value) === value) {
        matches.push(record)
        references.push(reference)
      }
    }

    await this._keyReferenceLookup.prune(key, current, references)

    return matches
  }

  public async add(id: string, value: T, expiresAt?: number): Promise<boolean> {
    const key = this.getRecordKey(id)
    this.validateScope(value)

    const lookups = this.getLookupKeys(value)
    const added = await this._cache.add(key, value, this.getTtl(expiresAt))

    if (added) {
      await this.publishLookups(id, lookups, expiresAt)
    }

    return added
  }

  public async save(
    id: string,
    value: T,
    version: string,
    expiresAt?: number,
  ): Promise<void> {
    const key = this.getRecordKey(id)
    this.validateScope(value)

    const lookups = this.getLookupKeys(value)

    await this._cache.save(key, value, version, this.getTtl(expiresAt))
    await this.publishLookups(id, lookups, expiresAt)
  }

  public async remove(id: string, version?: string): Promise<void> {
    const key = this.getRecordKey(id)

    if (version !== undefined) {
      // Replace the matched revision before deletion so newer records cannot be removed by stale writers.
      await this._cache.save(key, REMOVED, version, this._ttl)
    }

    // Lookups prune references after removing the record, without deleting shared lookup keys.
    await this._cache.remove(key)
  }

  private getTtl(expiresAt?: number): number {
    if (expiresAt === undefined) {
      return this._ttl
    }

    const ttl = Math.ceil((expiresAt - Date.now()) / 1000)

    if (ttl <= 0) {
      throw new CacheEntryNotFoundError()
    }

    return Math.min(ttl, this._ttl)
  }

  private getRecordKey(id: string): string {
    if (this._keys.isGlobal) {
      throw new RangeError('Cache record access requires a conversation scope')
    }

    return this._keys.buildRecordKey(this._keys.hashId(id))
  }

  private async readRecord(
    key: string,
    scope: string,
  ): Promise<ICacheEntry<T> | undefined> {
    const record = await this._cache.get<T | typeof REMOVED>(key)

    if (!record || record.value === REMOVED) {
      return undefined
    }

    if (!this.isScopeValid(record.value, scope)) {
      throw new CacheUnknownResultError()
    }

    return record as ICacheEntry<T>
  }

  private validateScope(value: T): void {
    if (!this.isScopeValid(value, this._keys.scope)) {
      throw new RangeError(
        'Cache record does not belong to the conversation scope',
      )
    }
  }

  private isScopeValid(value: T, scope: string): boolean {
    if (!this._resolveScope) {
      return typeof value === 'boolean'
    }

    return this._keys.isMatchingScope(this._resolveScope(value), scope)
  }

  private getLookupKeys(value: T): string[] {
    const keys: string[] = []

    for (const definition of this._lookups.values()) {
      const lookupValue = definition.resolve(value)

      if (lookupValue !== undefined) {
        keys.push(
          this._keys.buildLookupKey(
            definition.name,
            lookupValue,
            definition.scope === 'global',
          ),
        )
      }
    }

    return keys
  }

  private isExpiredOrInvalid(reference: ICacheKeyReference): boolean {
    return (
      reference.expiresAt <= Date.now() ||
      !this._keys.isOpaque(reference.scope) ||
      !this._keys.isOpaque(reference.id)
    )
  }

  private async publishLookups(
    id: string,
    lookups: string[],
    expiresAt?: number,
  ): Promise<void> {
    if (lookups.length === 0) {
      return
    }

    const reference: ICacheKeyReference = {
      id: this._keys.hashId(id),
      scope: this._keys.scope,
      expiresAt: expiresAt ?? Date.now() + this._ttl * 1000,
    }

    try {
      for (const key of lookups) {
        await this._keyReferenceLookup.publish(key, reference)
      }

      await this.verifyPublication(reference, lookups)
    } catch {
      // The record write succeeded. Its lookups may have been only partly published.
      throw new CacheUnknownResultError()
    }
  }

  private async verifyPublication(
    reference: ICacheKeyReference,
    lookups: string[],
  ): Promise<void> {
    const record = await this.readRecord(
      this._keys.buildRecordKey(reference.id),
      reference.scope,
    )
    const currentKeys = record ? this.getLookupKeys(record.value) : []

    for (const key of lookups) {
      const lookup = await this._keyReferenceLookup.find(key)
      const isPresent = lookup?.value.some(
        (entry) =>
          entry.id === reference.id &&
          entry.scope === reference.scope &&
          entry.expiresAt > Date.now(),
      )

      if (!currentKeys.includes(key) || !isPresent) {
        throw new CacheUnknownResultError()
      }
    }
  }
}

export { CacheRepository }
