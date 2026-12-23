import { CacheError } from './cache-error.js'

class CacheUnknownResultError extends CacheError {
  public constructor() {
    super('The cache write result is unknown.')
  }
}

export { CacheUnknownResultError }
