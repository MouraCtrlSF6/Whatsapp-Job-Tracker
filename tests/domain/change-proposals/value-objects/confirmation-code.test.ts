import { describe, expect, it } from 'vitest'
import { ConfirmationCode } from '../../../../src/domain/change-proposals/value-objects/confirmation-code.js'

describe('ConfirmationCode', () => {
  it('normaliza e valida um código de seis caracteres hexadecimais', () => {
    const code = new ConfirmationCode('abc123')

    expect(code.value).toBe('ABC123')
    expect(code.isMatching('aBC123')).toBe(true)
    expect(code.isMatching('ABC124')).toBe(false)
    expect(() => new ConfirmationCode('ABC12')).toThrow()
    expect(() => new ConfirmationCode('ZBC123')).toThrow()
  })
})
