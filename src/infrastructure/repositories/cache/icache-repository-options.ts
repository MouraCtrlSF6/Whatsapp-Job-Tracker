import type { ICacheLookup } from './icache-lookup.js'

type ICacheRepositoryOptions<T> = {
  readonly namespace: string
  readonly environment: string
  readonly scope: string
  readonly ttl: number
  readonly lookups?: readonly ICacheLookup<T>[]
  readonly resolveScope?: (value: T) => string
} & ([T] extends [boolean]
  ? unknown
  : { readonly resolveScope: (value: T) => string })

export type { ICacheRepositoryOptions }
