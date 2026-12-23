import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { SqliteState } from '../../../../src/infrastructure/persistence/sqlite/sqlite-state.js'
describe('persistência operacional', () => {
  it('mantém mensagens e histórico entre reinícios e limita histórico', () => {
    const directory = mkdtempSync(join(tmpdir(), 'job-bot-'))

    try {
      const path = join(directory, 'bot.sqlite')

      const first = new SqliteState(path)

      first.remember('Pedido', 'Proposta')
      first.claim('1')
      first.complete('1', 'Resposta')
      first.close()

      const database = new DatabaseSync(path)

      try {
        expect(
          database
            .prepare("SELECT name FROM sqlite_master WHERE name = 'settings'")
            .get(),
        ).toBeUndefined()
      } finally {
        database.close()
      }

      const second = new SqliteState(path)

      expect(second.claim('1')).toMatchObject({
        fresh: false,
        previous: { reply: 'Resposta' },
      })
      expect(second.history()).toHaveLength(2)

      for (let index = 0; index < 20; index++) {
        second.remember(`Q${index}`, `A${index}`)
      }

      expect(second.history()).toHaveLength(20)
      second.close()
    } finally {
      rmSync(directory, {
        recursive: true,
        force: true,
      })
    }
  })
})
