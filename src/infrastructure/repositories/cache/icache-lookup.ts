interface ICacheLookup<T> {
  readonly name: string
  readonly scope?: 'global'
  resolve(value: T): string | undefined
}

export type { ICacheLookup }
