import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { CacheRepository } from '../../../../src/infrastructure/repositories/cache/cache-repository.js'
import { CacheConflictError } from '../../../../src/infrastructure/services/cache/errors/cache-conflict-error.js'
import { MemcachedService } from '../../../../src/infrastructure/services/cache/memcached-service.js'

const port = process.env.MEMCACHED_INTEGRATION_PORT
const clients: MemcachedService[] = []
const CONVERSATION = '555555550001@s.whatsapp.net'
const OTHER_CONVERSATION = '555555550002@s.whatsapp.net'
const RECORD = {
  active: true,
  jid: CONVERSATION,
}

function connect(): MemcachedService {
  const client = new MemcachedService(
    process.env.MEMCACHED_HOST ?? '127.0.0.1',
    Number(port),
    3000,
  )

  clients.push(client)

  return client
}

function createRepositories(
  client: MemcachedService,
  environment: string,
  scope: string,
) {
  return ['proposals', 'operations', 'sessions'].map(
    (namespace) =>
      new CacheRepository<typeof RECORD>(client, {
        namespace,
        environment,
        scope,
        ttl: 15,
        resolveScope: (record) => record.jid,
        lookups: [
          {
            name: 'active',
            scope: namespace === 'proposals' ? undefined : 'global',
            resolve: (record) => (record.active ? 'all' : undefined),
          },
        ],
      }),
  )
}

afterEach(() => {
  for (const client of clients.splice(0)) {
    client.close()
  }
})

describe.runIf(Boolean(port))('Memcached repository integration', () => {
  it('recovers all three categories through a fresh client and discovers only global lookups across conversations', async () => {
    const environment = randomUUID()
    const initialClient = connect()
    const repositories = createRepositories(
      initialClient,
      environment,
      CONVERSATION,
    )

    for (const repository of repositories) {
      expect(await repository.add('same-id', RECORD)).toBe(true)
    }

    initialClient.close()

    const resumedClient = connect()
    const resumed = createRepositories(resumedClient, environment, CONVERSATION)
    const otherConversation = createRepositories(
      resumedClient,
      environment,
      OTHER_CONVERSATION,
    )
    const [proposals, operations, sessions] = createRepositories(
      resumedClient,
      environment,
      'global',
    )

    for (const repository of resumed) {
      const record = await repository.findById('same-id')

      expect(record?.value).toEqual(RECORD)
      expect(await repository.findByLookup('active', 'all')).toEqual([record])
      expect(
        await repository.add('same-id', { ...RECORD, active: false }),
      ).toBe(false)
    }

    for (const repository of otherConversation) {
      expect(await repository.findById('same-id')).toBeUndefined()
      expect(await repository.findByLookup('active', 'all')).toEqual([])
    }

    expect(await operations!.findByLookup('active', 'all')).toHaveLength(1)
    expect(await sessions!.findByLookup('active', 'all')).toHaveLength(1)
    await expect(proposals!.findByLookup('active', 'all')).rejects.toThrow(
      RangeError,
    )

    for (const repository of resumed) {
      await repository.remove('same-id')
      expect(await repository.findByLookup('active', 'all')).toEqual([])
    }
  })

  it('reports stale CAS versions and expires records with their references', async () => {
    const repository = new CacheRepository<typeof RECORD>(connect(), {
      namespace: 'operations',
      environment: randomUUID(),
      scope: CONVERSATION,
      ttl: 3,
      resolveScope: (record) => record.jid,
      lookups: [
        {
          name: 'active',
          resolve: (record) => (record.active ? 'all' : undefined),
        },
      ],
    })

    await repository.add('same-id', RECORD)

    const record = await repository.findById('same-id')

    await repository.save('same-id', RECORD, record!.version)
    await expect(
      repository.save('same-id', RECORD, record!.version),
    ).rejects.toBeInstanceOf(CacheConflictError)

    await expect
      .poll(() => repository.findById('same-id'), { timeout: 4000 })
      .toBeUndefined()
    expect(await repository.findByLookup('active', 'all')).toEqual([])
  }, 8000)
})
