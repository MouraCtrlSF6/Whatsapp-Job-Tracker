import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { BusinessError } from '../../../domain/errors.js'
import type {
  ChangeProposal,
  ProposalSnapshot,
} from '../../../domain/change-proposals/change-proposal.js'
import { ChangeProposalFactory } from '../../../domain/change-proposals/factories/change-proposal-factory.js'
import { ProposalState } from '../../../domain/change-proposals/proposal-values.js'
import type { IChangeProposalRepository } from '../../../domain/change-proposals/repositories/ichange-proposal-repository.js'

class SqliteChangeProposalRepository implements IChangeProposalRepository {
  private readonly _database: DatabaseSync

  constructor(path: string) {
    if (path !== ':memory:') {
      mkdirSync(dirname(path), { recursive: true })
    }

    this._database = new DatabaseSync(path)

    try {
      this.initialize()
    } catch (error) {
      this._database.close()

      throw error
    }
  }

  pending(): ChangeProposal | undefined {
    const row = this._database
      .prepare('SELECT version, payload FROM change_proposals WHERE slot = 1')
      .get()

    if (!row) {
      return undefined
    }

    if (row.version === 1) {
      throw new BusinessError(
        'Há uma proposta de versão anterior pendente. Resolva-a na versão anterior antes de migrar.',
      )
    }

    if (row.version !== 2) {
      throw new BusinessError('Versão de proposta persistida incompatível.')
    }

    return ChangeProposalFactory.rehydrate(
      JSON.parse(String(row.payload)) as ProposalSnapshot,
    )
  }

  save(proposal: ChangeProposal): void {
    this.ensurePending(proposal)
    this._database.exec('BEGIN IMMEDIATE')

    try {
      this.validateReplacement(proposal)
      this._database
        .prepare(
          'INSERT INTO change_proposals(slot, id, version, payload) VALUES (1, ?, 2, ?) ON CONFLICT(slot) DO UPDATE SET id = excluded.id, version = excluded.version, payload = excluded.payload',
        )
        .run(proposal.id, JSON.stringify(proposal.snapshot))
      this._database.exec('COMMIT')
    } catch (error) {
      this._database.exec('ROLLBACK')

      throw error
    }
  }

  remove(id: string): void {
    this._database
      .prepare('DELETE FROM change_proposals WHERE slot = 1 AND id = ?')
      .run(id)
  }

  close(): void {
    this._database.close()
  }

  private ensurePending(proposal: ChangeProposal): void {
    if (
      ![
        ProposalState.Prepared,
        ProposalState.Applying,
        ProposalState.Uncertain,
      ].includes(proposal.state)
    ) {
      throw new BusinessError(
        'Uma proposta encerrada não pode permanecer pendente.',
      )
    }
  }

  private initialize(): void {
    this._database.exec(
      'PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; CREATE TABLE IF NOT EXISTS change_proposals(slot INTEGER PRIMARY KEY CHECK(slot = 1), id TEXT NOT NULL UNIQUE, version INTEGER NOT NULL, payload TEXT NOT NULL);',
    )

    this.pending()

    const legacy = this._database
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'settings'",
      )
      .get()

    if (
      legacy &&
      this._database
        .prepare("SELECT value FROM settings WHERE key = 'pending'")
        .get()
    ) {
      throw new BusinessError(
        'Há uma proposta antiga pendente. Resolva-a na versão anterior antes de migrar.',
      )
    }
  }

  private validateReplacement(proposal: ChangeProposal): void {
    const previous = this.pending()

    if (!previous) {
      return
    }

    if (previous.id === proposal.id) {
      this.validateContinuation(previous, proposal)

      return
    }

    this.validatePreparedReplacement(previous, proposal)
  }

  private validatePreparedReplacement(
    previous: ChangeProposal,
    proposal: ChangeProposal,
  ): void {
    if (
      previous.state !== ProposalState.Prepared ||
      proposal.state !== ProposalState.Prepared
    ) {
      throw new BusinessError(
        'Há uma gravação de resultado incerto. Envie reconciliar antes de outro pedido.',
      )
    }
  }

  private validateContinuation(
    previous: ChangeProposal,
    next: ChangeProposal,
  ): void {
    const original = {
      ...previous.snapshot,
      state: ProposalState.Prepared,
    }

    const updated = {
      ...next.snapshot,
      state: ProposalState.Prepared,
    }

    if (JSON.stringify(original) !== JSON.stringify(updated)) {
      throw new BusinessError(
        'Não é permitido alterar uma intenção persistida.',
      )
    }

    this.validateProgress(previous, next)
  }

  private validateProgress(
    previous: ChangeProposal,
    next: ChangeProposal,
  ): void {
    if (
      previous.state !== ProposalState.Prepared &&
      next.state === ProposalState.Prepared
    ) {
      throw new BusinessError('Não é permitido repetir uma gravação incerta.')
    }

    if (
      previous.state === ProposalState.Uncertain &&
      next.state === ProposalState.Applying
    ) {
      throw new BusinessError('Não é permitido reiniciar uma gravação incerta.')
    }
  }
}

export { SqliteChangeProposalRepository }
