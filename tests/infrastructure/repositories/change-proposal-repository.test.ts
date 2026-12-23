import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ChangeProposalFactory } from '../../../src/domain/change-proposals/factories/change-proposal-factory.js'
import {
  ProposalKind,
  ProposalState,
} from '../../../src/domain/change-proposals/proposal-values.js'
import { ProposalTargetConflictError } from '../../../src/domain/change-proposals/repositories/ichange-proposal-repository.js'
import { ChangeProposalRepository } from '../../../src/infrastructure/repositories/change-proposal-repository.js'
import { CacheConflictError } from '../../../src/infrastructure/services/cache/errors/cache-conflict-error.js'
import { CacheEntryNotFoundError } from '../../../src/infrastructure/services/cache/errors/cache-entry-not-found-error.js'
import { CacheUnknownResultError } from '../../../src/infrastructure/services/cache/errors/cache-unknown-result-error.js'
import type { ICacheEntry } from '../../../src/infrastructure/services/cache/icache-entry.js'
import type { ICacheService } from '../../../src/infrastructure/services/cache/icache-service.js'
import { MemcachedService } from '../../../src/infrastructure/services/cache/memcached-service.js'
import { changeForJob, job } from '../../support/fakes.js'
import { MemoryChangeProposalRepository } from '../../support/memory-change-proposal-repository.js'

const CONVERSATION = '555555550001@g.us'
const OTHER_CONVERSATION = '555555550002@s.whatsapp.net'
const port = process.env.MEMCACHED_INTEGRATION_PORT
const clients: MemcachedService[] = []

class TestCache implements ICacheService {
  private readonly _entries = new Map<
    string,
    ICacheEntry<unknown> & { expiresAt: number }
  >()
  private _version = 0

  public async get<T>(key: string): Promise<ICacheEntry<T> | undefined> {
    const entry = this.read(key)

    if (entry) {
      return {
        value: JSON.parse(JSON.stringify(entry.value)) as T,
        version: entry.version,
      }
    }
  }

  public async add<T>(key: string, value: T, ttl: number): Promise<boolean> {
    if (this.read(key)) {
      return false
    }

    this.write(key, value, ttl)

    return true
  }

  public async save<T>(
    key: string,
    value: T,
    version: string,
    ttl: number,
  ): Promise<void> {
    const entry = this.read(key)

    if (!entry) {
      throw new CacheEntryNotFoundError()
    }

    if (entry.version !== version) {
      throw new CacheConflictError()
    }

    this.write(key, value, ttl)
  }

  public async remove(key: string): Promise<void> {
    this._entries.delete(key)
  }

  private read(key: string) {
    const entry = this._entries.get(key)

    if (entry && entry.expiresAt > Date.now()) {
      return entry
    }
  }

  private write(key: string, value: unknown, ttl: number): void {
    this._version += 1
    this._entries.set(key, {
      value: structuredClone(value),
      version: String(this._version),
      expiresAt: Date.now() + ttl * 1000,
    })
  }
}

function prepareProposal(
  id = 'proposal',
  code = 'ABC123',
  conversationId = CONVERSATION,
  applicationId = id,
) {
  return ChangeProposalFactory.create({
    id,
    code,
    conversationId,
    kind: ProposalKind.Edit,
    scope: 'Painel',
    change: {
      before: changeForJob(job, applicationId).after,
      after: changeForJob(job, applicationId).after,
    },
  })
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

afterEach(() => {
  vi.useRealTimers()

  for (const client of clients.splice(0)) {
    client.close()
  }
})

describe.each([
  [
    'Memcached simulado',
    () => new ChangeProposalRepository(new TestCache(), 'test'),
  ],
  ['memória', () => new MemoryChangeProposalRepository()],
] as const)('ChangeProposalRepository em %s', (_, makeRepository) => {
  it('isola a conversa, admite múltiplas propostas e localiza a operação iniciada globalmente', async () => {
    const repository = makeRepository()
    const first = prepareProposal()
    const second = prepareProposal('second', 'ABC124')
    const other = prepareProposal(first.id, 'ABC123', OTHER_CONVERSATION)

    expect(await repository.add(first)).toBe(true)
    expect(await repository.add(second)).toBe(true)
    expect(await repository.add(other)).toBe(true)
    expect(await repository.findByConversation(CONVERSATION)).toHaveLength(2)
    expect(
      await repository.findByConversation(OTHER_CONVERSATION),
    ).toHaveLength(1)
    expect(
      await repository.findById(OTHER_CONVERSATION, second.id),
    ).toBeUndefined()
    expect(
      await repository.findByApplicationId(CONVERSATION, second.id),
    ).toMatchObject({ proposal: second })

    const stored = (await repository.findByCode(CONVERSATION, 'abc123'))!

    stored.proposal.begin('ABC123')
    await repository.save(stored.proposal, stored.version)
    expect(
      (await repository.findInProgress()).map(
        ({ proposal }) => proposal.snapshot,
      ),
    ).toEqual([stored.proposal.snapshot])
  })

  it('só aceita uma confirmação e rejeita a remoção de uma versão antiga', async () => {
    const repository = makeRepository()
    const proposal = prepareProposal()

    await repository.add(proposal)

    const first = (await repository.findById(CONVERSATION, proposal.id))!
    const second = (await repository.findByCode(CONVERSATION, 'ABC123'))!

    first.proposal.begin('ABC123')
    second.proposal.begin('ABC123')

    const results = await Promise.allSettled([
      repository.save(first.proposal, first.version),
      repository.save(second.proposal, second.version),
    ])

    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(
      1,
    )
    expect(results.find(({ status }) => status === 'rejected')).toMatchObject({
      reason: expect.any(CacheConflictError),
    })
    await expect(
      repository.remove(first.proposal, first.version),
    ).rejects.toBeInstanceOf(CacheConflictError)

    const latest = (await repository.findById(CONVERSATION, proposal.id))!

    latest.proposal.commit()
    await repository.remove(latest.proposal, latest.version)
    expect(await repository.findById(CONVERSATION, proposal.id)).toBeUndefined()
    expect(await repository.findByCode(CONVERSATION, 'ABC123')).toBeUndefined()
    expect(await repository.findInProgress()).toEqual([])
  })

  it('reserva código e candidatura de forma exclusiva e libera a candidatura ao encerrar', async () => {
    const repository = makeRepository()
    const first = prepareProposal('first', 'ABC123')
    const sameCode = prepareProposal('other', 'ABC123')

    expect(
      (
        await Promise.all([repository.add(first), repository.add(sameCode)])
      ).filter(Boolean),
    ).toHaveLength(1)

    const winner = (await repository.findByCode(CONVERSATION, 'ABC123'))!
    const competing = prepareProposal(
      'competing',
      'ABC124',
      CONVERSATION,
      winner.proposal.id,
    )

    await expect(repository.add(competing)).rejects.toBeInstanceOf(
      ProposalTargetConflictError,
    )
    expect(await repository.findByCode(CONVERSATION, 'ABC124')).toBeUndefined()
    winner.proposal.cancel()
    await repository.remove(winner.proposal, winner.version)
    expect(await repository.add(competing)).toBe(true)
  })

  it('troca o código e não renova o prazo das demais propostas', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(1000)

    const repository = makeRepository()
    const first = prepareProposal()
    const second = prepareProposal('second', 'ABC124')

    await repository.add(first)
    await repository.add(second)
    vi.setSystemTime(1550)

    const current = (await repository.findById(CONVERSATION, second.id))!

    current.proposal.revise(current.proposal.change!.after, 'ABC125')
    await repository.save(current.proposal, current.version)
    expect(await repository.findByCode(CONVERSATION, 'ABC124')).toBeUndefined()

    vi.setSystemTime(first.expiresAt)
    expect(await repository.findByCode(CONVERSATION, 'ABC123')).toBeUndefined()
    expect(await repository.findById(CONVERSATION, first.id)).toBeUndefined()
    expect(
      (await repository.findByCode(CONVERSATION, 'ABC125'))?.proposal.expiresAt,
    ).toBe(current.proposal.expiresAt)
    vi.setSystemTime(current.proposal.expiresAt)
    expect(await repository.findByCode(CONVERSATION, 'ABC125')).toBeUndefined()
  })

  it('não cria duas propostas para uma mesma oportunidade mesmo com novos IDs de candidatura', async () => {
    const repository = makeRepository()
    const first = ChangeProposalFactory.create({
      id: 'first',
      code: 'ABC123',
      conversationId: CONVERSATION,
      kind: ProposalKind.Create,
      scope: 'Painel',
      change: changeForJob(job, 'first-application'),
    })
    const second = ChangeProposalFactory.create({
      ...first.snapshot,
      id: 'second',
      code: 'DEF456',
      change: changeForJob(job, 'second-application'),
    })

    const results = await Promise.allSettled([
      repository.add(first),
      repository.add(second),
    ])

    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(
      1,
    )
    expect(results.find(({ status }) => status === 'rejected')).toMatchObject({
      reason: expect.any(ProposalTargetConflictError),
    })
  })

  it('só admite uma proposta concorrente por candidatura e conversa', async () => {
    const repository = makeRepository()
    const first = prepareProposal('first', 'ABC123', CONVERSATION, 'app')
    const second = prepareProposal('second', 'ABC124', CONVERSATION, 'app')
    const results = await Promise.allSettled([
      repository.add(first),
      repository.add(second),
    ])

    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(
      1,
    )
    expect(results.find(({ status }) => status === 'rejected')).toMatchObject({
      reason: expect.any(ProposalTargetConflictError),
    })
    expect(await repository.findByConversation(CONVERSATION)).toHaveLength(1)
    expect(
      await repository.findByApplicationId(CONVERSATION, 'app'),
    ).toBeDefined()
  })
})

describe('falha parcial na cache de propostas', () => {
  it('preserva a autorização consumida ao falhar a publicação da gravação iniciada', async () => {
    const cache = new TestCache()
    const repository = new ChangeProposalRepository(cache, 'test')
    const proposal = prepareProposal()

    await repository.add(proposal)

    const stored = (await repository.findById(CONVERSATION, proposal.id))!
    const add = cache.add.bind(cache)

    vi.spyOn(cache, 'add').mockImplementation(async (key, value, ttl) => {
      if (key.includes(':index:')) {
        throw new Error('lookup unavailable')
      }

      return add(key, value, ttl)
    })

    stored.proposal.begin('ABC123')
    await expect(
      repository.save(stored.proposal, stored.version),
    ).rejects.toBeInstanceOf(CacheUnknownResultError)
    expect(
      (await repository.findById(CONVERSATION, proposal.id))?.proposal.state,
    ).toBe(ProposalState.Applying)
    expect(() => stored.proposal.begin('ABC123')).toThrow()
  })
})

describe.runIf(Boolean(port))('Memcached real para propostas', () => {
  it('persiste o snapshot para outro cliente e usa CAS ao disputar o mesmo código de confirmação', async () => {
    const environment = randomUUID()
    const firstClient = connect()
    const first = new ChangeProposalRepository(firstClient, environment)
    const second = new ChangeProposalRepository(connect(), environment)
    const proposal = prepareProposal()

    await first.add(proposal)

    const initial = (await first.findById(CONVERSATION, proposal.id))!
    const resumed = (await second.findByCode(CONVERSATION, 'abc123'))!

    expect(resumed.proposal.snapshot).toEqual(initial.proposal.snapshot)
    initial.proposal.begin('ABC123')
    resumed.proposal.begin('ABC123')

    const results = await Promise.allSettled([
      first.save(initial.proposal, initial.version),
      second.save(resumed.proposal, resumed.version),
    ])

    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(
      1,
    )
    expect(results.find(({ status }) => status === 'rejected')).toMatchObject({
      reason: expect.any(CacheConflictError),
    })

    firstClient.close()

    const [applying] = await second.findInProgress()

    expect(applying?.proposal.state).toBe(ProposalState.Applying)
    expect(
      await second.findByCode(OTHER_CONVERSATION, 'ABC123'),
    ).toBeUndefined()
    applying!.proposal.commit()
    await second.remove(applying!.proposal, applying!.version)
    expect(await second.findInProgress()).toEqual([])
  })
})
