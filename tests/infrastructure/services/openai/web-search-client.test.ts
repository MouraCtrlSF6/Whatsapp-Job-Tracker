import { describe, expect, it, vi } from 'vitest'

import { WebSearchLinkReader } from '../../../../src/infrastructure/services/openai/web-search-link-reader.js'

import { searchResponse } from '../../../support/search-response.js'

const mocks = vi.hoisted(() => ({
  construct: vi.fn(),
  create: vi.fn(),
}))

vi.mock('openai', () => ({
  default: class {
    responses = { create: mocks.create }

    constructor(options: unknown) {
      mocks.construct(options)
    }
  },
}))

describe('cliente interno de busca', () => {
  it('configura timeout de 30 segundos e desabilita retries do SDK', async () => {
    const reader = new WebSearchLinkReader(
      'test-key',
      'configured-model',
      { now: () => 100 },
      vi.fn(),
      async () => [{ address: '93.184.216.34', family: 4 }],
    )

    mocks.create.mockResolvedValue(searchResponse('https://example.org/job'))
    await reader.read('https://example.org/job')
    expect(mocks.construct).toHaveBeenCalledWith({
      apiKey: 'test-key',
      timeout: 30000,
      maxRetries: 0,
    })
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'configured-model' }),
      { signal: expect.any(AbortSignal) },
    )
  })
})
