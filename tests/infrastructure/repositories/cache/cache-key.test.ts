import { describe, expect, it } from 'vitest'
import { CacheKey } from '../../../../src/infrastructure/repositories/cache/cache-key.js'

const CONVERSATION = '555555550001@s.whatsapp.net'
const OTHER_CONVERSATION = '555555550002@s.whatsapp.net'
const ID = 'message@identifier'
const LOOKUP_NAME = 'by-recipient'
const ENVIRONMENT = 'test'
const NAMESPACE = 'proposals'

describe('CacheKey', () => {
  it('separates environments, namespaces, and conversations in opaque record keys', () => {
    const keys = new CacheKey(ENVIRONMENT, NAMESPACE, CONVERSATION)
    const id = keys.hashId(ID)
    const recordKey = keys.buildRecordKey(id)
    const sameScope = new CacheKey(ENVIRONMENT, NAMESPACE, CONVERSATION)
    const otherEnvironment = new CacheKey('production', NAMESPACE, CONVERSATION)
    const otherNamespace = new CacheKey(ENVIRONMENT, 'operations', CONVERSATION)
    const otherScope = new CacheKey(ENVIRONMENT, NAMESPACE, OTHER_CONVERSATION)

    expect(sameScope.buildRecordKey(id)).toBe(recordKey)
    expect(otherEnvironment.buildRecordKey(id)).not.toBe(recordKey)
    expect(otherNamespace.buildRecordKey(id)).not.toBe(recordKey)
    expect(otherScope.buildRecordKey(id)).not.toBe(recordKey)
    expect(recordKey).not.toContain(CONVERSATION)
    expect(recordKey).not.toContain(ID)
    expect(Buffer.byteLength(recordKey)).toBeLessThanOrEqual(250)
    expect(keys.isMatchingScope(CONVERSATION, keys.scope)).toBe(true)
    expect(keys.isMatchingScope(OTHER_CONVERSATION, keys.scope)).toBe(false)
  })

  it('shares only global lookup keys across conversations and hashes lookup values', () => {
    const first = new CacheKey(ENVIRONMENT, NAMESPACE, CONVERSATION)
    const second = new CacheKey(ENVIRONMENT, NAMESPACE, OTHER_CONVERSATION)
    const scopedKey = first.buildLookupKey(LOOKUP_NAME, CONVERSATION, false)
    const globalKey = first.buildLookupKey(LOOKUP_NAME, CONVERSATION, true)

    expect(second.buildLookupKey(LOOKUP_NAME, CONVERSATION, false)).not.toBe(
      scopedKey,
    )
    expect(second.buildLookupKey(LOOKUP_NAME, CONVERSATION, true)).toBe(
      globalKey,
    )
    expect(scopedKey).not.toBe(globalKey)
    expect(globalKey).not.toContain(CONVERSATION)
    expect(globalKey).not.toContain(LOOKUP_NAME)
    expect(Buffer.byteLength(globalKey)).toBeLessThanOrEqual(250)
  })
})
