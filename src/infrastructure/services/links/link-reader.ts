import type { LinkReadMethod } from '../../../application/enums/link-read-method.js'

interface LinkReader {
  forMessage?(): LinkReader
  read(link: string): Promise<{
    url: string
    text: string
    method?: LinkReadMethod
    sources?: string[]
  }>
}

export type { LinkReader }
