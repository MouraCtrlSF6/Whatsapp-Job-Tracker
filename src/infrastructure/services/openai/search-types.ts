import type {
  Response,
  ResponseCreateParamsNonStreaming,
} from 'openai/resources/responses/responses.js'

type SearchResponse = Pick<Response, 'output' | 'output_text' | 'status'> &
  Partial<Pick<Response, 'usage'>>

// The API supports this limit; the installed SDK exposes it on responses but omits it on requests.
type SearchRequest = ResponseCreateParamsNonStreaming & {
  max_tool_calls: number
}

interface SearchClient {
  create(request: SearchRequest, signal: AbortSignal): Promise<SearchResponse>
}

enum SearchOutcome {
  Success = 'success',
  SourceMismatch = 'source_mismatch',
  Incomplete = 'incomplete',
  Unavailable = 'unavailable',
  Credits = 'credits',
  Timeout = 'timeout',
}

interface SearchMetrics {
  event: 'link_web_search'
  outcome: SearchOutcome
  durationMs: number
  requestAttempts: number
  searchCalls?: number
  inputTokens?: number
  outputTokens?: number
}

interface SearchAttempt {
  outcome: SearchOutcome
  attempted: boolean
  response?: SearchResponse
}

export { SearchOutcome }

export type {
  SearchResponse,
  SearchRequest,
  SearchClient,
  SearchMetrics,
  SearchAttempt,
}
