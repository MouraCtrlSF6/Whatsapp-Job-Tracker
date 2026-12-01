import type {
  ResponseOutputText,
  ResponseFunctionWebSearch,
} from 'openai/resources/responses/responses.js'
import { normalizedLink } from '../../links/normalized-link.js'
import type { SearchResponse } from '../search-types.js'

function sameLink(candidate: string, expected: string): boolean {
  try {
    return normalizedLink(candidate) === expected
  } catch {
    return false
  }
}

function verifiedSearchCall(
  call: ResponseFunctionWebSearch,
  link: string,
): boolean {
  if (call.status !== 'completed') {
    return false
  }

  const action = call.action

  return (
    action?.type === 'search' &&
    Boolean(action.sources?.some((source) => sameLink(source.url, link)))
  )
}

function hasVerifiedSearch(response: SearchResponse, link: string): boolean {
  const calls = response.output.filter(
    (item) => item.type === 'web_search_call',
  )

  return calls.length === 1 && verifiedSearchCall(calls[0]!, link)
}

function outputTextParts(response: SearchResponse): ResponseOutputText[] {
  return response.output.flatMap((item) =>
    item.type === 'message' && item.status === 'completed'
      ? item.content.filter((part) => part.type === 'output_text')
      : [],
  )
}

function verifiedCitations(part: ResponseOutputText, link: string): boolean {
  const citations = part.annotations.filter(
    (annotation) => annotation.type === 'url_citation',
  )

  return (
    Boolean(part.text.trim()) &&
    citations.length > 0 &&
    citations.every((citation) => sameLink(citation.url, link))
  )
}

function verifiedText(
  response: SearchResponse,
  link: string,
): string | undefined {
  if (!hasVerifiedSearch(response, link)) {
    return
  }

  return (
    outputTextParts(response)
      .filter((part) => verifiedCitations(part, link))
      .map((part) => part.text)
      .join('\n')
      .trim() || undefined
  )
}

export { verifiedText }
