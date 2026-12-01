import { Entity } from './entity.js'

abstract class AggregateRoot<
  TId extends string | number = string,
> extends Entity<TId> {}

export { AggregateRoot }
