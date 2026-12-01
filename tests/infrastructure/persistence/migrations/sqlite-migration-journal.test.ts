import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { SqliteMigrationJournal } from '../../../../src/infrastructure/persistence/migrations/sqlite-migration-journal.js'
import { buildMigration } from '../../../../src/infrastructure/persistence/migrations/migration-plan.js'
import { migrationSource } from '../../../support/fakes.js'
describe('SqliteMigrationJournal', () => {
  it('preserva o manifesto v2 após reabertura e impede substituição', () => {
    const directory = mkdtempSync(join(tmpdir(), 'migration-test-'))

    const database = join(directory, 'journal.sqlite')

    const plan = buildMigration(migrationSource(), 'v2:test')

    const first = new SqliteMigrationJournal(database)

    first.save(plan)
    first.close()

    const second = new SqliteMigrationJournal(database)

    try {
      expect(second.load('v2:test')).toEqual(plan)
      expect(second.load('missing')).toBeUndefined()
      expect(() =>
        second.save({
          ...plan,
          source: {
            ...plan.source,
            opportunities: 'Mudou',
          },
        }),
      ).toThrow('não pode ser substituído')
      second.complete('v2:test')
      expect(second.load('v2:test')).toEqual(plan)

      const raw = new DatabaseSync(database)

      try {
        expect(
          raw
            .prepare('SELECT version, completed FROM aggregate_migrations')
            .get(),
        ).toMatchObject({
          version: 2,
          completed: 1,
        })
      } finally {
        raw.close()
      }
    } finally {
      second.close()
      rmSync(directory, {
        recursive: true,
        force: true,
      })
    }
  })
  it('preserva manifestos v1 e bloqueia somente os incompletos relacionados às origens', () => {
    const directory = mkdtempSync(join(tmpdir(), 'migration-v1-test-'))

    const database = join(directory, 'journal.sqlite')

    const journal = new SqliteMigrationJournal(database)

    const raw = new DatabaseSync(database)

    const payload = JSON.stringify({
      version: 1,
      source: 'Painel',
      entries: [],
    })

    try {
      raw
        .prepare('INSERT INTO aggregate_migrations VALUES (?, 1, ?, 0)')
        .run('sheet/Oportunidades/Candidaturas', payload)
      expect(() =>
        journal.ensureNoLegacy('sheet', ['Oportunidades', 'Candidaturas']),
      ).toThrow('versão 1 incompleta')
      expect(() =>
        journal.ensureNoLegacy('other', ['Oportunidades', 'Candidaturas']),
      ).not.toThrow()
      expect(() =>
        journal.ensureNoLegacy('sheet', ['Other', 'Another']),
      ).not.toThrow()
      expect(() =>
        journal.ensureNoLegacy('sheet', ['Oportunidades', 'Another']),
      ).toThrow()
      raw.exec('UPDATE aggregate_migrations SET completed = 1')
      expect(() =>
        journal.ensureNoLegacy('sheet', ['Oportunidades', 'Candidaturas']),
      ).not.toThrow()
      journal.save(buildMigration(migrationSource(), 'v2:test'))
      expect(
        raw
          .prepare('SELECT payload FROM aggregate_migrations WHERE version = 1')
          .get()?.payload,
      ).toBe(payload)
      expect(
        raw.prepare('SELECT count(*) as total FROM aggregate_migrations').get()
          ?.total,
      ).toBe(2)
    } finally {
      raw.close()
      journal.close()
      rmSync(directory, {
        recursive: true,
        force: true,
      })
    }
  })
})
