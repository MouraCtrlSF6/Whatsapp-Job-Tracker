interface ICacheRecord<T> {
  readonly operationId: string
  readonly value: T
}

export type { ICacheRecord }
