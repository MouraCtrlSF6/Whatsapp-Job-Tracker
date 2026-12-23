import type { ChangeProposal } from '../../src/domain/change-proposals/change-proposal.js'
import { ChangeProposalFactory } from '../../src/domain/change-proposals/factories/change-proposal-factory.js'
import {
  getProposalApplicationId,
  getProposalOpportunityLink,
  getProposalOpportunityReference,
  preservesInProgressProposal,
  type ProposalSnapshot,
} from '../../src/domain/change-proposals/proposal-snapshot.js'
import { ProposalState } from '../../src/domain/change-proposals/proposal-values.js'
import {
  ProposalCodeConflictError,
  ProposalTargetConflictError,
  type IChangeProposalRepository,
  type IStoredProposal,
} from '../../src/domain/change-proposals/repositories/ichange-proposal-repository.js'
import { CacheConflictError } from '../../src/infrastructure/services/cache/errors/cache-conflict-error.js'
import { CacheEntryNotFoundError } from '../../src/infrastructure/services/cache/errors/cache-entry-not-found-error.js'

interface ISnapshotEntry {
  readonly snapshot: ProposalSnapshot
  readonly version: string
}

class MemoryChangeProposalRepository implements IChangeProposalRepository {
  private readonly _entries = new Map<string, ISnapshotEntry>()
  private readonly _retiredCodes = new Map<string, number>()
  private _version = 0

  public async findById(
    conversationId: string,
    id: string,
  ): Promise<IStoredProposal | undefined> {
    const entry = this.getCurrent(this.getKey(conversationId, id))

    if (entry) {
      return this.restore(entry)
    }
  }

  public async findByCode(
    conversationId: string,
    code: string,
  ): Promise<IStoredProposal | undefined> {
    return (await this.findByConversation(conversationId)).find(
      ({ proposal }) => proposal.matchesCode(code),
    )
  }

  public async findByApplicationId(
    conversationId: string,
    id: string,
  ): Promise<IStoredProposal | undefined> {
    return (await this.findByConversation(conversationId)).find(
      ({ proposal }) => getProposalApplicationId(proposal.snapshot) === id,
    )
  }

  public async findByConversation(
    conversationId: string,
  ): Promise<IStoredProposal[]> {
    return this.list()
      .filter(({ snapshot }) => snapshot.conversationId === conversationId)
      .map((entry) => this.restore(entry))
  }

  public async findInProgress(): Promise<IStoredProposal[]> {
    return this.list()
      .filter(
        ({ snapshot }) =>
          snapshot.state === ProposalState.Applying ||
          snapshot.state === ProposalState.Uncertain,
      )
      .map((entry) => this.restore(entry))
  }

  public async add(proposal: ChangeProposal): Promise<boolean> {
    const snapshot = proposal.snapshot
    const key = this.getKey(snapshot.conversationId, snapshot.id)

    if (this.getCurrent(key)) {
      return false
    }

    try {
      this.validate(snapshot)
    } catch (error) {
      if (error instanceof ProposalCodeConflictError) {
        return false
      }

      throw error
    }

    this.write(key, snapshot)

    return true
  }

  public async save(proposal: ChangeProposal, version: string): Promise<void> {
    const key = this.getKey(proposal.conversationId, proposal.id)
    const current = this.checkVersion(key, version)
    const snapshot = proposal.snapshot

    if (!preservesInProgressProposal(current, snapshot)) {
      throw new CacheConflictError()
    }

    this.validate(snapshot)

    if (
      current.state !== ProposalState.Draft &&
      snapshot.state !== ProposalState.Draft &&
      current.code !== snapshot.code
    ) {
      this._retiredCodes.set(
        this.getKey(current.conversationId, current.code),
        current.expiresAt,
      )
    }

    this.write(key, snapshot)
  }

  public async remove(
    proposal: ChangeProposal,
    version: string,
  ): Promise<void> {
    const key = this.getKey(proposal.conversationId, proposal.id)

    this.checkVersion(key, version)
    this._entries.delete(key)
  }

  private list(): ISnapshotEntry[] {
    return [...this._entries.keys()].flatMap((key) => {
      const current = this.getCurrent(key)

      return current ? [current] : []
    })
  }

  private getCurrent(key: string): ISnapshotEntry | undefined {
    const entry = this._entries.get(key)

    if (entry && entry.snapshot.expiresAt > Date.now()) {
      return entry
    }

    this._entries.delete(key)
  }

  private checkVersion(key: string, version: string): ProposalSnapshot {
    const current = this.getCurrent(key)

    if (!current) {
      throw new CacheEntryNotFoundError()
    }

    if (current.version !== version) {
      throw new CacheConflictError()
    }

    return current.snapshot
  }

  private write(key: string, snapshot: ProposalSnapshot): void {
    this._version += 1
    this._entries.set(key, {
      snapshot,
      version: String(this._version),
    })
  }

  private validate(snapshot: ProposalSnapshot): void {
    if (snapshot.expiresAt <= Date.now()) {
      throw new CacheEntryNotFoundError()
    }

    for (const [key, expiresAt] of this._retiredCodes) {
      if (expiresAt <= Date.now()) {
        this._retiredCodes.delete(key)
      }
    }

    if (
      snapshot.state !== ProposalState.Draft &&
      this._retiredCodes.has(
        this.getKey(snapshot.conversationId, snapshot.code),
      )
    ) {
      throw new ProposalCodeConflictError()
    }

    const candidates = this.list()
      .map(({ snapshot }) => snapshot)
      .filter(
        (other) =>
          other.conversationId === snapshot.conversationId &&
          other.id !== snapshot.id,
      )

    for (const other of candidates) {
      if (
        snapshot.state !== ProposalState.Draft &&
        other.state !== ProposalState.Draft &&
        other.code === snapshot.code
      ) {
        throw new ProposalCodeConflictError()
      }

      if (
        [
          getProposalApplicationId,
          getProposalOpportunityLink,
          getProposalOpportunityReference,
        ].some((resolve) => {
          const key = resolve(snapshot)

          return key !== undefined && key === resolve(other)
        })
      ) {
        throw new ProposalTargetConflictError()
      }
    }
  }

  private getKey(conversationId: string, id: string): string {
    return JSON.stringify([conversationId, id])
  }

  private restore({ snapshot, version }: ISnapshotEntry): IStoredProposal {
    return {
      proposal: ChangeProposalFactory.rehydrate(snapshot),
      version,
    }
  }
}

export { MemoryChangeProposalRepository }
