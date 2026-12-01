import { ValueObject } from '../../primitives/value-object.js'
import { enumField, textField } from '../../validation.js'
import { Consultancy } from '../opportunity-values.js'

class Company extends ValueObject<readonly [string, Consultancy]> {
  constructor(name: string, consultancy: Consultancy) {
    super([
      textField(
        name,
        'company',
        300
      ),
      enumField(
        consultancy,
        'consultancy',
        Object.values(Consultancy)
      ),
    ])
  }

  get name(): string {
    return this.components[0]
  }

  get consultancy(): Consultancy {
    return this.components[1]
  }

  get normalizedName(): string {
    return this.name
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
  }
}

export { Company }
