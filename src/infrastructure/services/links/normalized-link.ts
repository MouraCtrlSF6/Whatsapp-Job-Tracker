import { httpLink } from '../../../domain/validation.js'

function normalizedLink(link: string): string {
  const url = new URL(httpLink(link))

  url.hash = ''

  return url.toString()
}

export { normalizedLink }
