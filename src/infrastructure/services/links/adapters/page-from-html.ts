import type { LinkReader } from '../link-reader.js'
import { load } from 'cheerio'

import { LinkReadMethod } from '../../../../application/enums/link-read-method.js'

function isCollectable(value: unknown, depth: number): boolean {
  return Boolean(value) && typeof value === 'object' && depth <= 6
}

function collectJobPostings(value: unknown, depth = 0): string[] {
  if (!isCollectable(value, depth)) {
    return []
  }

  if (Array.isArray(value)) {
    return value
      .slice(0, 30)
      .flatMap((item) => collectJobPostings(item, depth + 1))
  }

  return postingsFromObject(value as Record<string, unknown>, depth)
}

function postingsFromObject(
  item: Record<string, unknown>,
  depth: number,
): string[] {
  const types = Array.isArray(item['@type']) ? item['@type'] : [item['@type']]

  const postings = types.includes('JobPosting')
    ? [JSON.stringify(item).slice(0, 12000)]
    : []

  return [...postings, ...collectJobPostings(item['@graph'], depth + 1)]
}

function htmlText(html: string): string {
  const $ = load(html)

  const postings: string[] = []

  $('script[type="application/ld+json"]').each((_, element) => {
    try {
      postings.push(...collectJobPostings(JSON.parse($(element).text())))
    } catch {
      /* Invalid optional metadata does not invalidate visible page content. */
    }
  })

  $('script,style,noscript,iframe,svg,nav,footer').remove()

  const title = $('title').text()

  const description = $('meta[name="description"]').attr('content') ?? ''

  const body = $('body').text().replace(/\s+/g, ' ').trim()

  return `${title}\n${description}\n${postings.join('\n')}\n${body}`.slice(
    0,
    18000,
  )
}

function pageFromHtml(
  url: URL,
  html: string,
): Awaited<ReturnType<LinkReader['read']>> {
  return {
    url: url.toString(),
    text: htmlText(html),
    method: LinkReadMethod.Direct,
  }
}

export { pageFromHtml }
