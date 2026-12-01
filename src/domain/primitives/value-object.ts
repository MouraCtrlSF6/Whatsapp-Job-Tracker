type ValueComponent =
  string | number | boolean | bigint | symbol | null | undefined | ValueObject

/** Todo estado de valor deve ser representado nos componentes imutáveis. */
abstract class ValueObject<
  TComponents extends readonly ValueComponent[] = readonly ValueComponent[],
> {
  private readonly _components: Readonly<TComponents>

  protected constructor(components: TComponents) {
    this._components = Object.freeze([...components]) as Readonly<TComponents>
  }

  protected get components(): Readonly<TComponents> {
    return this._components
  }

  equals(other: unknown): boolean {
    if (
      !(other instanceof ValueObject) ||
      this.constructor !== other.constructor
    ) {
      return false
    }

    if (this._components.length !== other._components.length) {
      return false
    }

    return this._components.every((component, index) => {
      const otherComponent = other._components[index]

      if (component instanceof ValueObject) {
        return component.equals(otherComponent)
      }

      return Object.is(component, otherComponent)
    })
  }
}

export { ValueObject }

export type { ValueComponent }
