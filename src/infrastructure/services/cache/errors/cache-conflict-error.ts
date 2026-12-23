import { CacheError } from './cache-error.js'

class CacheConflictError extends CacheError {
  public constructor() {
    super('The cache entry has changed.')
  }
}

export { CacheConflictError }
