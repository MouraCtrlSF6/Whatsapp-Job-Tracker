import { createHash } from 'node:crypto'

const JID_PATTERN = /^\d+(?:-\d+)?(?::\d+)?@(?:s\.whatsapp\.net|g\.us|lid)$/
const HASH_PATTERN = /^[0-9a-f]{64}$/

class CacheKey {
  private readonly _prefix: string
  public readonly scope: string
  public readonly isGlobal: boolean

  public constructor(environment: string, namespace: string, scope: string) {
    if (!environment.trim() || !namespace.trim()) {
      throw new RangeError('Invalid cache environment or namespace')
    }

    this.isGlobal = scope === 'global'

    if (!this.isGlobal && !JID_PATTERN.test(scope)) {
      throw new RangeError('Invalid cache conversation scope')
    }

    this._prefix = `job-tracker:${this.hash(JSON.stringify([environment, namespace]))}`
    this.scope = this.hash(scope)
  }

  public hashId(id: string): string {
    if (!id.trim()) {
      throw new RangeError('Invalid cache record identifier')
    }

    return this.hash(id)
  }

  public buildRecordKey(idHash: string, scope = this.scope): string {
    return `${this._prefix}:record:${scope}:${idHash}`
  }

  public buildLookupKey(
    name: string,
    value: string,
    isGlobal: boolean,
  ): string {
    const scope = isGlobal ? this.hash('global') : this.scope
    const lookup = this.hash(JSON.stringify([name, value]))

    return `${this._prefix}:index:${scope}:${lookup}`
  }

  public isOpaque(value: string): boolean {
    return HASH_PATTERN.test(value)
  }

  public isMatchingScope(jid: string, scope: string): boolean {
    return JID_PATTERN.test(jid) && this.hash(jid) === scope
  }

  private hash(value: string): string {
    return createHash('sha256').update(value).digest('hex')
  }
}

export { CacheKey }
