import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SqliteChangeProposalRepository } from '../../../../src/infrastructure/repositories/sqlite/sqlite-change-proposal-repository.js'
import { ChangeProposalFactory } from '../../../../src/domain/change-proposals/factories/change-proposal-factory.js'
import {
  ProposalKind,
  ProposalState,
} from '../../../../src/domain/change-proposals/proposal-values.js'
import { changeForJob, job } from '../../../support/fakes.js'

function proposal(id = 'proposal') {
  return ChangeProposalFactory.create(
    {
      id,
      code: 'ABC123',
      kind: ProposalKind.Create,
      scope: 'test',
      change: changeForJob(job, 'app'),
    },
    1000,
  )
}

describe('SqliteChangeProposalRepository', () => {
  it('substitui proposta preparada e remove somente a identidade solicitada', () => {
    const repository = new SqliteChangeProposalRepository(':memory:')

    try {
      repository.save(proposal())
      repository.save(proposal('replacement'))
      repository.remove('proposal')

      expect(repository.pending()?.id).toBe('replacement')

      repository.remove('replacement')

      expect(repository.pending()).toBeUndefined()
    } finally {
      repository.close()
    }
  })

  it('preserva a intenção em caso de substituição ou regressão de uma operação incerta', () => {
    const repository = new SqliteChangeProposalRepository(':memory:')

    const change = proposal()

    try {
      change.begin(change.code, 1000)
      change.markUncertain()
      repository.save(change)

      expect(() => repository.save(proposal('replacement'))).toThrow('incerto')
      expect(() => repository.save(proposal())).toThrow('repetir')
      expect(() =>
        repository.save(
          ChangeProposalFactory.rehydrate({
            ...change.snapshot,
            code: 'FFFFFF',
          }),
        ),
      ).toThrow('intenção persistida')
      expect(repository.pending()?.snapshot).toEqual(change.snapshot)
      expect(repository.pending()?.state).toBe(ProposalState.Uncertain)
    } finally {
      repository.close()
    }
  })
})

describe('compatibilidade dos payloads de propostas', () => {
  it.each([1, 3])(
    'rejeita proposta de versão %s e preserva o registro',
    (version) => {
      const directory = mkdtempSync(join(tmpdir(), 'proposal-version-'))

      const path = join(directory, 'state.sqlite')

      const database = new DatabaseSync(path)

      const payload = 'payload of an unsupported version'

      try {
        database.exec(
          'CREATE TABLE change_proposals(slot INTEGER PRIMARY KEY, id TEXT, version INTEGER, payload TEXT)',
        )
        database
          .prepare('INSERT INTO change_proposals VALUES (1, ?, ?, ?)')
          .run('old', version, payload)
        expect(() => new SqliteChangeProposalRepository(path)).toThrow(
          'Versão de proposta persistida incompatível.',
        )
        expect(
          database
            .prepare('SELECT version, payload FROM change_proposals')
            .get(),
        ).toMatchObject({
          version,
          payload,
        })
      } finally {
        database.close()
        rmSync(directory, {
          recursive: true,
          force: true,
        })
      }
    },
  )
  it('grava payload versão 2 e reconstitui candidatura completa após reinício', () => {
    const directory = mkdtempSync(join(tmpdir(), 'proposal-v2-'))

    const path = join(directory, 'state.sqlite')

    const first = new SqliteChangeProposalRepository(path)

    const expected = proposal()

    first.save(expected)
    first.close()

    const database = new DatabaseSync(path)

    try {
      database.exec(`
        CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        INSERT INTO settings VALUES ('pending', 'old proposal');
        CREATE TABLE aggregate_migrations (scope TEXT PRIMARY KEY, version INTEGER NOT NULL, payload TEXT NOT NULL, completed INTEGER NOT NULL DEFAULT 0);
        INSERT INTO aggregate_migrations VALUES ('test', 2, 'old journal', 1);
      `)

      const second = new SqliteChangeProposalRepository(path)

      try {
        expect(
          database.prepare('SELECT version FROM change_proposals').get()
            ?.version,
        ).toBe(2)
        expect(second.pending()?.snapshot).toEqual(expected.snapshot)
        expect(second.pending()?.change.after.opportunity.externalId).toBe(
          '00042',
        )
        expect(
          database.prepare('SELECT value FROM settings').get()?.value,
        ).toBe('old proposal')
        expect(
          database.prepare('SELECT payload FROM aggregate_migrations').get()
            ?.payload,
        ).toBe('old journal')
      } finally {
        second.close()
      }
    } finally {
      database.close()
      rmSync(directory, {
        recursive: true,
        force: true,
      })
    }
  })
})
