import { CacheError } from './cache-error.js'

class CacheUnavailableError extends CacheError {
  public constructor() {
    super('The cache is unavailable.')
  }
}

export { CacheUnavailableError }
