import type { SearchResponse } from '../../src/infrastructure/services/openai/web-search-link-reader.js'

function searchResponse(
  link: string,
  text = 'Título: Backend Engineer. Empresa: Exemplo. Região: Brasil.',
): SearchResponse {
  return {
    status: 'completed',
    output_text: text,
    usage: {
      input_tokens: 5000,
      input_tokens_details: {
        cached_tokens: 0,
        cache_write_tokens: 0,
      },
      output_tokens: 500,
      output_tokens_details: { reasoning_tokens: 100 },
      total_tokens: 5500,
    },
    output: [
      {
        type: 'web_search_call',
        id: 'ws_1',
        status: 'completed',
        action: {
          type: 'search',
          sources: [
            {
              type: 'url',
              url: link,
            },
          ],
        },
      },
      {
        type: 'message',
        id: 'msg_1',
        role: 'assistant',
        status: 'completed',
        content: [
          {
            type: 'output_text',
            text,
            annotations: [
              {
                type: 'url_citation',
                url: link,
                title: 'Vaga',
                start_index: 0,
                end_index: text.length,
              },
            ],
            logprobs: [],
          },
        ],
      },
    ],
  }
}

export { searchResponse }
