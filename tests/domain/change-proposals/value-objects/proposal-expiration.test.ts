import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProposalExpiration } from '../../../../src/domain/change-proposals/value-objects/proposal-expiration.js'

afterEach(() => {
  vi.useRealTimers()
})

describe('ProposalExpiration', () => {
  it('preserva o instante absoluto e expira exatamente ao chegar no limite', () => {
    vi.useFakeTimers()
    vi.setSystemTime(1000)

    const expiration = ProposalExpiration.start()

    expect(expiration.expiresAt).toBe(901000)
    vi.setSystemTime(900999)
    expect(new ProposalExpiration(expiration.expiresAt).isExpired()).toBe(false)
    vi.setSystemTime(901000)
    expect(expiration.isExpired()).toBe(true)
    expect(() => new ProposalExpiration(0)).toThrow()
    expect(() => new ProposalExpiration(Number.NaN)).toThrow()
  })
})
