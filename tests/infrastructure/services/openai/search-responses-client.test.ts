import { describe, expect, it, vi } from 'vitest'

import { searchResponsesClient } from '../../../../src/infrastructure/services/openai/web-search-link-reader.js'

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

describe('cliente de busca isolado', () => {
  it('configura timeout de 30 segundos e desabilita retries do SDK', async () => {
    const client = searchResponsesClient('private-key')

    const controller = new AbortController()

    const request = {
      model: 'configured-model',
      input: 'test',
      max_tool_calls: 1,
    }

    mocks.create.mockResolvedValue(searchResponse('https://example.org/job'))
    await client.create(request, controller.signal)
    expect(mocks.construct).toHaveBeenCalledWith({
      apiKey: 'private-key',
      timeout: 30000,
      maxRetries: 0,
    })
    expect(mocks.create).toHaveBeenCalledWith(request, {
      signal: controller.signal,
    })
  })
})
