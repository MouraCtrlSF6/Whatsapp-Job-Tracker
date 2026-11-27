import { resolve } from 'node:path'
import { ESLint } from 'eslint'
import { describe, expect, it } from 'vitest'
import { formatSource } from '../../tooling/format.mjs'

describe('rotina de formatação', () => {
  it('preserva execução e atinge um resultado estável aceito pelo linter', async () => {
    const path = resolve('tests/tooling/fixture.js')

    const source = `function add(a, b, c) { if (a < 0) return 0; return a + b + c; }
const settings = { first: 1, second: 2 };
const value = add(settings.first, settings.second, (() => { return 3; })());
globalThis.result = value;`

    const eslint = new ESLint({ fix: true })

    const formatted = await formatSource(
      path,
      source,
      eslint,
    )

    const repeated = await formatSource(
      path,
      formatted,
      eslint,
    )

    const evaluate = (code) => {
      const sandbox = {}

      new Function('globalThis', code)(sandbox)

      return sandbox.result
    }

    expect(evaluate(formatted)).toBe(evaluate(source))
    expect(repeated).toBe(formatted)

    const [result] = await new ESLint().lintText(formatted, { filePath: path })

    expect(result.errorCount).toBe(0)
  })

  it('reorganiza módulos preservando exports e a ordem de inicialização', async () => {
    const path = resolve('tests/tooling/module-fixture.mjs')

    const source = `const order = [];
export const first = (order.push('first'), 2);
export class Counter { read() { return first + offset; } }
const offset = (order.push('offset'), 3);
import { basename } from 'node:path';
export const label = basename('/tmp/example');
export { order as initialization };
export default { read() { return first + offset; } };`

    const eslint = new ESLint({ fix: true })

    const formatted = await formatSource(
      path,
      source,
      eslint,
    )

    const before = await import(
      `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`,
    )

    const after = await import(
      `data:text/javascript;base64,${Buffer.from(formatted).toString('base64')}`,
    )

    expect(Object.keys(after)).toEqual(Object.keys(before))
    expect(after.initialization).toEqual(before.initialization)
    expect(new after.Counter().read()).toBe(new before.Counter().read())
    expect(after.default.read()).toBe(before.default.read())
    expect(after.label).toBe(before.label)
    expect(await formatSource(
      path,
      formatted,
      eslint,
    )).toBe(formatted)

    const [result] = await new ESLint().lintText(formatted, { filePath: path })

    expect(result.errorCount).toBe(0)
  })
})
