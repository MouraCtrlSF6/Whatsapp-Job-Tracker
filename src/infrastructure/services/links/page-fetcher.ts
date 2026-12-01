import { request as httpRequest } from 'node:http'

import { request as httpsRequest } from 'node:https'

import type { IncomingMessage } from 'node:http'

import {
  LinkReadError,
  LinkReadFailure,
  httpFailure,
} from './link-read-error.js'

import type { Address } from './public-address.js'

const MAX_PAGE_BYTES = 1024 * 1024

const REDIRECT_STATUSES = [301, 302, 303, 307, 308]

interface Page {
  status: number
  contentType: string
  body: string
  location?: string
}

type PageFetcher = (
  url: URL,
  address: Address,
  signal: AbortSignal,
) => Promise<Page>

function readBody(response: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []

    let bytes = 0

    response.on('data', (chunk: Buffer) => {
      bytes += chunk.length

      if (bytes > MAX_PAGE_BYTES) {
        response.destroy(
          new LinkReadError(
            LinkReadFailure.TooLarge,
            'Página muito grande. Envie os dados por texto.',
          ),
        )

        return
      }

      chunks.push(chunk)
    })

    response.on('error', reject)
    response.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
  })
}

async function parseResponse(response: IncomingMessage): Promise<Page> {
  const status = response.statusCode ?? 0

  const contentType = response.headers['content-type'] ?? ''

  if (REDIRECT_STATUSES.includes(status)) {
    response.destroy()

    return {
      status,
      contentType,
      body: '',
      location: response.headers.location,
    }
  }

  if (status !== 200) {
    response.destroy()

    throw httpFailure(status)
  }

  validateContent(response, contentType)

  return {
    status,
    contentType,
    body: await readBody(response),
  }
}

function validateContent(response: IncomingMessage, contentType: string): void {
  if (
    !/^(text\/html|application\/xhtml\+xml)(;|$)/i.test(contentType) ||
    (response.headers['content-encoding'] &&
      response.headers['content-encoding'] !== 'identity')
  ) {
    response.destroy()

    throw new LinkReadError(
      LinkReadFailure.UnsupportedFormat,
      'Página indisponível ou em formato não suportado. Envie os dados por texto.',
    )
  }
}

const fetchPage: PageFetcher = (url, address, signal) =>
  new Promise((resolve, reject) => {
    const request = (url.protocol === 'https:' ? httpsRequest : httpRequest)(
      url,
      {
        signal,
        agent: false,
        headers: {
          'User-Agent': 'JobTracker/0.1',
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Encoding': 'identity',
        },
        // Pin the validated DNS answer; keep the original hostname for Host and TLS verification.
        lookup: (_hostname, options, callback) => {
          if (options.all) {
            callback(null, [address])

            return
          }

          callback(
            null,
            address.address,
            address.family
          )
        },
      },
      (response) => {
        void parseResponse(response).then(resolve, reject)
      },
    )

    request.on('error', reject)
    request.end()
  })

export { MAX_PAGE_BYTES, REDIRECT_STATUSES, fetchPage }

export type { Page, PageFetcher }
