abstract class Entity<TId extends string | number = string> {
  private readonly _id: TId

  protected constructor(id: TId) {
    if (
      (typeof id === 'string' && id.trim().length === 0) ||
      (typeof id === 'number' && !Number.isFinite(id))
    ) {
      throw new Error('A identidade da entidade deve ser preenchida e finita.')
    }

    this._id = id
  }

  get id(): TId {
    return this._id
  }

  equals(other: unknown): boolean {
    return (
      other instanceof Entity &&
      this.constructor === other.constructor &&
      this.id === other.id
    )
  }
}

export { Entity }
