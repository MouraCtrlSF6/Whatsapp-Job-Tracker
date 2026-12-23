import { CacheError } from './cache-error.js'

class CacheEntryNotFoundError extends CacheError {
  public constructor() {
    super('The cache entry was not found.')
  }
}

export { CacheEntryNotFoundError }
