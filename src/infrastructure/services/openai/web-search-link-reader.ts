import type { Clock } from '../../../shared-kernel/contracts/clock.js'
import type { LinkReader } from '../links/link-reader.js'
import { lookup } from 'node:dns/promises'
import OpenAI from 'openai'
import { LinkReadMethod } from '../../../application/enums/link-read-method.js'

import { BusinessError } from '../../../domain/errors.js'
import { normalizedLink } from '../links/normalized-link.js'
import { resolvePublic, type AddressResolver } from '../links/public-address.js'
import { verifiedText } from './adapters/search-response.js'
import { SEARCH_INSTRUCTIONS } from './search-instructions.js'
import { SearchOutcome } from './search-types.js'
import type {
  SearchAttempt,
  SearchClient,
  SearchMetrics,
  SearchRequest,
  SearchResponse,
} from './search-types.js'

function searchResponsesClient(apiKey: string): SearchClient {
  const client = new OpenAI({
    apiKey,
    timeout: 30000,
    maxRetries: 0,
  })

  return {
    create: (request, signal) => client.responses.create(request, { signal }),
  }
}

class WebSearchLinkReader implements LinkReader {
  constructor(
    private readonly _client: SearchClient,
    private readonly _model: string,
    private readonly _clock: Clock,
    private readonly _report: (metrics: SearchMetrics) => void,
    private readonly _resolve: AddressResolver = (host) =>
      lookup(host, { all: true }),
  ) {}

  async read(link: string): ReturnType<LinkReader['read']> {
    const url = new URL(normalizedLink(link))

    const startedAt = this._clock.now()

    const attempt: SearchAttempt = {
      outcome: SearchOutcome.Unavailable,
      attempted: false,
    }

    const controller = new AbortController()

    const deadline = this.deadline(controller)

    try {
      attempt.response = await Promise.race([
        this.search(
          url,
          controller.signal,
          attempt
        ),
        deadline.expired,
      ])

      return this.result(
        attempt.response,
        url,
        attempt
      )
    } catch (error) {
      throw this.failure(
        error,
        controller.signal,
        attempt
      )
    } finally {
      clearTimeout(deadline.timeout)
      this.report(attempt, startedAt)
    }
  }

  private deadline(controller: AbortController) {
    let timeout: ReturnType<typeof setTimeout> | undefined

    const expired = new Promise<never>((_, reject) => {
      timeout = setTimeout(() => {
        controller.abort()
        reject(new Error('search_timeout'))
      }, 30000)
    })

    return {
      expired,
      timeout,
    }
  }

  private async search(
    url: URL,
    signal: AbortSignal,
    attempt: SearchAttempt,
  ): Promise<SearchResponse> {
    // Validate before disclosing a URL; a stalled DNS lookup cannot start a request after timeout.
    await resolvePublic(url, this._resolve)
    signal.throwIfAborted()
    attempt.attempted = true

    return this._client.create(this.request(url), signal)
  }

  private request(url: URL): SearchRequest {
    return {
      model: this._model,
      instructions: SEARCH_INSTRUCTIONS,
      input: JSON.stringify({ url: url.toString() }),
      tools: [
        {
          type: 'web_search',
          filters: { allowed_domains: [url.hostname] },
          search_context_size: 'low',
        },
      ],
      tool_choice: 'required',
      reasoning: { effort: 'low' },
      store: false,
      max_tool_calls: 1,
      max_output_tokens: 2000,
      include: ['web_search_call.action.sources'],
    }
  }

  private result(
    response: SearchResponse,
    url: URL,
    attempt: SearchAttempt,
  ): Awaited<ReturnType<LinkReader['read']>> {
    if (response.status !== 'completed') {
      attempt.outcome = SearchOutcome.Incomplete

      throw new BusinessError(
        'A leitura direta falhou e a busca não foi concluída. Envie os dados da vaga por texto.',
      )
    }

    const text = verifiedText(response, url.toString())

    if (!text) {
      attempt.outcome = SearchOutcome.SourceMismatch

      throw new BusinessError(
        'A leitura direta falhou e a busca não encontrou dados com fonte válida para o mesmo link. Envie os dados da vaga por texto.',
      )
    }

    attempt.outcome = SearchOutcome.Success

    return {
      url: url.toString(),
      text: text.slice(0, 18000),
      method: LinkReadMethod.WebSearch,
      sources: [url.toString()],
    }
  }

  private failure(
    error: unknown,
    signal: AbortSignal,
    attempt: SearchAttempt,
  ): BusinessError {
    if (error instanceof BusinessError) {
      return error
    }

    return this.externalFailure(
      error,
      signal,
      attempt
    )
  }

  private externalFailure(
    error: unknown,
    signal: AbortSignal,
    attempt: SearchAttempt,
  ): BusinessError {
    const failure = error as {
      code?: string
      name?: string
    }

    if (this.exhaustedCredits(failure.code)) {
      attempt.outcome = SearchOutcome.Credits

      return new BusinessError(
        'A leitura direta falhou e a busca está sem créditos disponíveis na API. Envie os dados da vaga por texto.',
      )
    }

    if (signal.aborted || failure.name === 'APIConnectionTimeoutError') {
      attempt.outcome = SearchOutcome.Timeout

      return new BusinessError(
        'A leitura direta falhou e o tempo da busca esgotou. Envie os dados da vaga por texto.',
      )
    }

    return new BusinessError(
      'A leitura direta falhou e a busca está indisponível. Envie os dados da vaga por texto.',
    )
  }

  private exhaustedCredits(code: string | undefined): boolean {
    return code === 'credit_balance_exhausted' || code === 'insufficient_quota'
  }

  private report(attempt: SearchAttempt, startedAt: number): void {
    this._report({
      event: 'link_web_search',
      outcome: attempt.outcome,
      durationMs: Math.max(0, this._clock.now() - startedAt),
      requestAttempts: attempt.attempted ? 1 : 0,
      searchCalls: attempt.response?.output.filter(
        (item) => item.type === 'web_search_call',
      ).length,
      inputTokens: attempt.response?.usage?.input_tokens,
      outputTokens: attempt.response?.usage?.output_tokens,
    })
  }
}

export { WebSearchLinkReader, searchResponsesClient, SearchOutcome }

export type { SearchClient, SearchResponse, SearchMetrics }
