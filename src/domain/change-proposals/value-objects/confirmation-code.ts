import { BusinessError } from '../../errors.js'
import { ValueObject } from '../../primitives/value-object.js'

class ConfirmationCode extends ValueObject<readonly [string]> {
  public constructor(value: string) {
    if (typeof value !== 'string' || !/^[A-Fa-f\d]{6}$/.test(value)) {
      throw new BusinessError('Código de confirmação inválido.')
    }

    super([value.toUpperCase()])
    Object.freeze(this)
  }

  public get value(): string {
    return this.components[0]
  }

  public isMatching(value: string): boolean {
    return this.value === value.toUpperCase()
  }
}

export { ConfirmationCode }
