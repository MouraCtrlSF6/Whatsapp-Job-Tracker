import { BusinessError } from '../errors.js'

function exactSnapshot<T extends object>(input: T, validated: T): void {
  for (const key of Object.keys(validated) as (keyof T)[]) {
    if (input[key] !== validated[key]) {
      throw new BusinessError(`Estado persistido inválido: ${String(key)}.`)
    }
  }
}

export { exactSnapshot }
