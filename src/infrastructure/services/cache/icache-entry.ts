interface ICacheEntry<T> {
  readonly value: T
  readonly version: string
}

export type { ICacheEntry }
