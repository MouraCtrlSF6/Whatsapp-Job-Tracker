import { describe, expect, it } from 'vitest'
import { AggregateRoot } from '../../../src/domain/primitives/aggregate-root.js'
import { Entity } from '../../../src/domain/primitives/entity.js'
import { ValueObject } from '../../../src/domain/primitives/value-object.js'
import type { ValueComponent } from '../../../src/domain/primitives/value-object.js'

class Candidate extends Entity {
  constructor(
    id: string,
    public name: string,
  ) {
    super(id)
  }
}

class Company extends Entity {
  constructor(id: string) {
    super(id)
  }
}

class Application extends AggregateRoot<number> {
  constructor(id: number) {
    super(id)
  }
}

class Amount extends ValueObject<readonly [number, string]> {
  constructor(value: number, currency: string) {
    super([value, currency])
  }

  get value(): number {
    return this.components[0]
  }
}

class Fee extends Amount {}

class Values extends ValueObject {
  constructor(components: readonly ValueComponent[]) {
    super(components)
  }

  get values(): readonly ValueComponent[] {
    return this.components
  }
}

describe('Entity', () => {
  it('compara tipo e identidade, independentemente do estado e da instância', () => {
    const first = new Candidate('42', 'Lucas')

    const second = new Candidate('42', 'Outro nome')

    expect(first.equals(first)).toBe(true)
    expect(first.equals(second)).toBe(true)
    expect(second.equals(first)).toBe(true)

    second.name = 'Nome atualizado'

    expect(first.equals(second)).toBe(true)
    expect(first.id).toBe('42')
    expect(first.equals(new Candidate('43', 'Lucas'))).toBe(false)
    expect(first.equals(new Company('42'))).toBe(false)
  })

  it('rejeita comparações com valores que não são entidades', () => {
    const candidate = new Candidate('42', 'Lucas')

    for (const other of [null, undefined, '42', { id: '42' }]) {
      expect(candidate.equals(other)).toBe(false)
    }
  })

  it('rejeita identidades vazias e números não finitos', () => {
    expect(() => new Candidate('', 'Lucas')).toThrow()
    expect(() => new Candidate('  ', 'Lucas')).toThrow()

    for (const id of [NaN, Infinity, -Infinity]) {
      expect(() => new Application(id)).toThrow()
    }
  })
})

describe('AggregateRoot', () => {
  it('é uma entidade com identidade fornecida externamente e estável', () => {
    const application = new Application(0)

    expect(application).toBeInstanceOf(Entity)
    expect(application.id).toBe(0)
    expect(application.equals(new Application(0))).toBe(true)
    expect(application.equals(new Application(1))).toBe(false)
    expect(Reflect.set(
      application,
      'id',
      1
    )).toBe(false)
    expect(application.id).toBe(0)
  })
})

describe('ValueObject', () => {
  it('compara todos os componentes e o tipo concreto, sem identidade', () => {
    const amount = new Amount(100, 'BRL')

    const equivalent = new Amount(100, 'BRL')

    expect(amount.equals(amount)).toBe(true)
    expect(amount.equals(equivalent)).toBe(true)
    expect(equivalent.equals(amount)).toBe(true)
    expect(amount.equals(new Amount(200, 'BRL'))).toBe(false)
    expect(amount.equals(new Amount(100, 'USD'))).toBe(false)
    expect(amount.equals(new Fee(100, 'BRL'))).toBe(false)
  })

  it('compara objetos de valor aninhados pelo valor', () => {
    const first = new Values([new Amount(100, 'BRL'), true, null])

    const second = new Values([new Amount(100, 'BRL'), true, null])

    expect(first.equals(second)).toBe(true)
    expect(second.equals(first)).toBe(true)
    expect(first.equals(new Values([new Amount(200, 'BRL'), true, null]))).toBe(
      false,
    )
  })

  it('preserva ordem, quantidade e tipo dos componentes', () => {
    expect(new Values([1, 2]).equals(new Values([2, 1]))).toBe(false)
    expect(new Values([undefined]).equals(new Values([]))).toBe(false)
    expect(new Values([1]).equals(new Values(['1']))).toBe(false)
    expect(new Values([]).equals(new Values([]))).toBe(true)
  })

  it('copia e congela os componentes para preservar seu valor', () => {
    const input: ValueComponent[] = [new Amount(100, 'BRL'), 'original']

    const value = new Values(input)

    input[0] = new Amount(200, 'BRL')
    input.push('outro')

    expect(value.equals(new Values([new Amount(100, 'BRL'), 'original']))).toBe(
      true,
    )
    expect(Object.isFrozen(value.values)).toBe(true)
    expect(Reflect.set(
      value.values,
      '1',
      'alterado'
    )).toBe(false)

    const amount = new Amount(100, 'BRL')

    expect(Reflect.set(
      amount,
      'value',
      200
    )).toBe(false)
    expect(amount.value).toBe(100)
  })

  it('rejeita comparações com valores que não são objetos de valor', () => {
    const amount = new Amount(100, 'BRL')

    for (const other of [null, undefined, 100, { value: 100 }]) {
      expect(amount.equals(other)).toBe(false)
    }
  })
})
