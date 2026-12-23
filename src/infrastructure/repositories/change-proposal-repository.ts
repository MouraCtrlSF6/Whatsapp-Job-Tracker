import { randomUUID } from 'node:crypto'
import type { ChangeProposal } from '../../domain/change-proposals/change-proposal.js'
import { ChangeProposalFactory } from '../../domain/change-proposals/factories/change-proposal-factory.js'
import {
  getProposalApplicationId,
  getProposalOpportunityLink,
  getProposalOpportunityReference,
  preservesInProgressProposal,
  type ProposalSnapshot,
} from '../../domain/change-proposals/proposal-snapshot.js'
import { ProposalState } from '../../domain/change-proposals/proposal-values.js'
import {
  ProposalCodeConflictError,
  ProposalTargetConflictError,
  type IChangeProposalRepository,
  type IStoredProposal,
} from '../../domain/change-proposals/repositories/ichange-proposal-repository.js'
import { PROPOSAL_DURATION_SECONDS } from '../../domain/change-proposals/value-objects/proposal-expiration.js'
import { CacheConflictError } from '../services/cache/errors/cache-conflict-error.js'
import { CacheEntryNotFoundError } from '../services/cache/errors/cache-entry-not-found-error.js'
import { CacheUnknownResultError } from '../services/cache/errors/cache-unknown-result-error.js'
import type { ICacheEntry } from '../services/cache/icache-entry.js'
import type { ICacheService } from '../services/cache/icache-service.js'
import { CacheRepository } from './cache/cache-repository.js'
import type { ICacheLookup } from './cache/icache-lookup.js'

enum ProposalLookup {
  Conversation = 'conversation',
  State = 'state',
  Application = 'application',
  Code = 'code',
  OpportunityLink = 'opportunity-link',
  OpportunityReference = 'opportunity-reference',
  InProgress = 'in-progress',
}

const IN_PROGRESS = 'all'

const LOOKUPS: readonly ICacheLookup<ProposalSnapshot>[] = [
  {
    name: ProposalLookup.Conversation,
    resolve: (snapshot) => snapshot.conversationId,
  },
  {
    name: ProposalLookup.State,
    resolve: (snapshot) => snapshot.state,
  },
  {
    name: ProposalLookup.Application,
    resolve: getProposalApplicationId,
  },
  {
    name: ProposalLookup.Code,
    resolve: (snapshot) =>
      snapshot.state === ProposalState.Draft ? undefined : snapshot.code,
  },
  {
    name: ProposalLookup.OpportunityLink,
    resolve: getProposalOpportunityLink,
  },
  {
    name: ProposalLookup.OpportunityReference,
    resolve: getProposalOpportunityReference,
  },
  {
    name: ProposalLookup.InProgress,
    scope: 'global',
    resolve: (snapshot) =>
      snapshot.state === ProposalState.Applying ||
      snapshot.state === ProposalState.Uncertain
        ? IN_PROGRESS
        : undefined,
  },
]

interface IReservationKey {
  readonly lookup: string
  readonly value: string
}

interface IProposalReservation {
  readonly conversationId: string
  readonly proposalId: string
  readonly token: string
  readonly expiresAt: number
}

class ChangeProposalRepository implements IChangeProposalRepository {
  public constructor(
    private readonly _cache: ICacheService,
    private readonly _environment: string,
  ) {}

  public async findById(
    conversationId: string,
    id: string,
  ): Promise<IStoredProposal | undefined> {
    const entry = await this.createRepository(conversationId).findById(id)

    if (!entry || entry.value.expiresAt <= Date.now()) {
      return undefined
    }

    if (entry.value.id !== id) {
      throw new CacheUnknownResultError()
    }

    return this.restore(entry)
  }

  public async findByCode(
    conversationId: string,
    code: string,
  ): Promise<IStoredProposal | undefined> {
    const matches = await this.findByLookup(
      conversationId,
      ProposalLookup.Code,
      code.toUpperCase(),
    )

    return this.getUnique(matches)
  }

  public async findByApplicationId(
    conversationId: string,
    id: string,
  ): Promise<IStoredProposal | undefined> {
    const matches = await this.findByLookup(
      conversationId,
      ProposalLookup.Application,
      id,
    )

    return this.getUnique(matches)
  }

  public async findByConversation(
    conversationId: string,
  ): Promise<IStoredProposal[]> {
    return this.findByLookup(
      conversationId,
      ProposalLookup.Conversation,
      conversationId,
    )
  }

  public async findInProgress(): Promise<IStoredProposal[]> {
    return this.findByLookup('global', ProposalLookup.InProgress, IN_PROGRESS)
  }

  public async add(proposal: ChangeProposal): Promise<boolean> {
    const snapshot = proposal.snapshot
    const repository = this.createRepository(snapshot.conversationId)
    const acquired = new Map<string, IProposalReservation>()

    if (await repository.findById(snapshot.id)) {
      return false
    }

    try {
      await this.reserve(snapshot, undefined, acquired)

      if (await repository.add(snapshot.id, snapshot, snapshot.expiresAt)) {
        return true
      }
    } catch (error) {
      if (
        error instanceof ProposalCodeConflictError ||
        error instanceof CacheConflictError
      ) {
        await this.releaseAcquired(snapshot.conversationId, acquired)

        return false
      }

      if (
        error instanceof CacheEntryNotFoundError ||
        error instanceof ProposalTargetConflictError
      ) {
        await this.releaseAcquired(snapshot.conversationId, acquired)
      }

      throw error
    }

    await this.releaseAcquired(snapshot.conversationId, acquired)

    return false
  }

  public async save(proposal: ChangeProposal, version: string): Promise<void> {
    const snapshot = proposal.snapshot
    const repository = this.createRepository(snapshot.conversationId)
    const current = await this.getCurrent(repository, snapshot.id, version)
    const previousKeys = this.getReservationKeys(current)
    const acquired = new Map<string, IProposalReservation>()

    if (current.expiresAt <= Date.now()) {
      throw new CacheEntryNotFoundError()
    }

    if (!preservesInProgressProposal(current, snapshot)) {
      throw new CacheConflictError()
    }

    try {
      await this.reserve(snapshot, previousKeys, acquired)

      if (current.expiresAt <= Date.now()) {
        throw new CacheEntryNotFoundError()
      }

      await repository.save(snapshot.id, snapshot, version, snapshot.expiresAt)
    } catch (error) {
      if (
        error instanceof CacheConflictError ||
        error instanceof CacheEntryNotFoundError ||
        error instanceof ProposalCodeConflictError ||
        error instanceof ProposalTargetConflictError
      ) {
        await this.releaseAcquired(snapshot.conversationId, acquired)
      }

      throw error
    }

    const nextKeys = this.getReservationKeys(snapshot).map((key) =>
      this.getReservationId(key),
    )

    for (const key of previousKeys) {
      const id = this.getReservationId(key)

      if (key.lookup !== ProposalLookup.Code && !nextKeys.includes(id)) {
        await this.release(snapshot.conversationId, id, snapshot.id)
      }
    }
  }

  public async remove(
    proposal: ChangeProposal,
    version: string,
  ): Promise<void> {
    const repository = this.createRepository(proposal.conversationId)
    const current = await this.getCurrent(repository, proposal.id, version)

    await repository.remove(proposal.id, version)

    for (const key of this.getReservationKeys(current)) {
      await this.release(
        proposal.conversationId,
        this.getReservationId(key),
        proposal.id,
      )
    }
  }

  private async getCurrent(
    repository: CacheRepository<ProposalSnapshot>,
    id: string,
    version: string,
  ): Promise<ProposalSnapshot> {
    const current = await repository.findById(id)

    if (!current) {
      throw new CacheEntryNotFoundError()
    }

    if (current.version !== version || current.value.id !== id) {
      throw new CacheConflictError()
    }

    return current.value
  }

  private async reserve(
    snapshot: ProposalSnapshot,
    previousKeys: IReservationKey[] | undefined,
    acquired: Map<string, IProposalReservation>,
  ): Promise<void> {
    const repository = this.createReservationRepository(snapshot.conversationId)
    const existing = previousKeys?.map((key) => this.getReservationId(key))

    for (const key of this.getReservationKeys(snapshot)) {
      const id = this.getReservationId(key)

      if (existing?.includes(id)) {
        const current = await repository.findById(id)

        if (current?.value.proposalId === snapshot.id) {
          if (current.value.expiresAt < snapshot.expiresAt) {
            await repository.save(
              id,
              { ...current.value, expiresAt: snapshot.expiresAt },
              current.version,
              snapshot.expiresAt,
            )
          }

          continue
        }
      }

      const reservation: IProposalReservation = {
        conversationId: snapshot.conversationId,
        proposalId: snapshot.id,
        token: randomUUID(),
        expiresAt: snapshot.expiresAt,
      }

      if (!(await repository.add(id, reservation, snapshot.expiresAt))) {
        if (
          !previousKeys &&
          (await repository.findById(id))?.value.proposalId === snapshot.id
        ) {
          throw new CacheConflictError()
        }

        throw key.lookup === ProposalLookup.Code
          ? new ProposalCodeConflictError()
          : new ProposalTargetConflictError()
      }

      acquired.set(id, reservation)
    }
  }

  private async releaseAcquired(
    conversationId: string,
    acquired: Map<string, IProposalReservation>,
  ): Promise<void> {
    for (const [id, reservation] of acquired) {
      await this.release(
        conversationId,
        id,
        reservation.proposalId,
        reservation.token,
      )
    }
  }

  private async release(
    conversationId: string,
    id: string,
    proposalId: string,
    token?: string,
  ): Promise<void> {
    const repository = this.createReservationRepository(conversationId)
    const current = await repository.findById(id)

    if (
      !current ||
      current.value.proposalId !== proposalId ||
      (token && current.value.token !== token)
    ) {
      return
    }

    try {
      await repository.remove(id, current.version)
    } catch (error) {
      if (!(
        error instanceof CacheConflictError ||
        error instanceof CacheEntryNotFoundError
      )) {
        throw error
      }
    }
  }

  private getReservationKeys(snapshot: ProposalSnapshot): IReservationKey[] {
    const lookups = LOOKUPS.filter(
      ({ name }) =>
        name === ProposalLookup.Code ||
        name === ProposalLookup.Application ||
        name === ProposalLookup.OpportunityLink ||
        name === ProposalLookup.OpportunityReference,
    )
    const keys: IReservationKey[] = []

    for (const lookup of lookups) {
      const value = lookup.resolve(snapshot)

      if (value !== undefined) {
        keys.push({ lookup: lookup.name, value })
      }
    }

    return keys
  }

  private getReservationId(key: IReservationKey): string {
    return JSON.stringify([key.lookup, key.value])
  }

  private async findByLookup(
    conversationId: string,
    lookup: ProposalLookup,
    value: string,
  ): Promise<IStoredProposal[]> {
    const entries = await this.createRepository(conversationId).findByLookup(
      lookup,
      value,
    )

    return entries
      .filter(({ value }) => value.expiresAt > Date.now())
      .map((entry) => this.restore(entry))
  }

  private getUnique(entries: IStoredProposal[]): IStoredProposal | undefined {
    if (entries.length > 1) {
      throw new CacheUnknownResultError()
    }

    return entries[0]
  }

  private restore(entry: ICacheEntry<ProposalSnapshot>): IStoredProposal {
    return {
      proposal: ChangeProposalFactory.rehydrate(entry.value),
      version: entry.version,
    }
  }

  private createRepository(
    conversationId: string,
  ): CacheRepository<ProposalSnapshot> {
    return new CacheRepository<ProposalSnapshot>(this._cache, {
      namespace: 'change-proposals',
      environment: this._environment,
      scope: conversationId,
      ttl: PROPOSAL_DURATION_SECONDS,
      resolveScope: (snapshot) => snapshot.conversationId,
      lookups: LOOKUPS,
    })
  }

  private createReservationRepository(
    conversationId: string,
  ): CacheRepository<IProposalReservation> {
    return new CacheRepository<IProposalReservation>(this._cache, {
      namespace: 'change-proposal-reservations',
      environment: this._environment,
      scope: conversationId,
      ttl: PROPOSAL_DURATION_SECONDS,
      resolveScope: (reservation) => reservation.conversationId,
    })
  }
}

export { ChangeProposalRepository }
