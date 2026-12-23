import type { ICacheEntry } from './icache-entry.js'

interface ICacheWriteBudget {
  remaining: number
}

abstract class ICacheService {
  public abstract get<T>(key: string): Promise<ICacheEntry<T> | undefined>
  public abstract add<T>(
    key: string,
    value: T,
    ttl: number,
    budget?: ICacheWriteBudget,
  ): Promise<boolean>
  public abstract save<T>(
    key: string,
    value: T,
    version: string,
    ttl: number,
    budget?: ICacheWriteBudget,
  ): Promise<void>
  public abstract remove(key: string): Promise<void>
}

export { ICacheService }

export type { ICacheWriteBudget }
