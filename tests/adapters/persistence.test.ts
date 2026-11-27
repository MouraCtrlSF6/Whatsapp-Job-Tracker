import { ProposalKind, ProposalState } from '../../src/application/enums.js'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SqliteState } from '../../src/adapters/sqlite/sqlite-state.js'
import { acquireProcessLock } from '../../src/bootstrap/process-lock.js'
import { job } from '../support/fakes.js'
describe('persistência operacional', () => {
  it('mantém propostas, mensagens e histórico entre reinícios e limita histórico', () => {
    const directory = mkdtempSync(join(tmpdir(), 'job-bot-'))

    try {
      const path = join(directory, 'bot.sqlite')

      const first = new SqliteState(path)

      first.save({
        code: 'ABCDEF',
        kind: ProposalKind.Create,
        location: 'Painel',
        next: job,
        expiresAt: 1800000900000,
        state: ProposalState.Applying,
      })
      first.remember('Pedido', 'Proposta')
      first.claim('1')
      first.complete('1', 'Resposta')
      first.close()

      const second = new SqliteState(path)

      expect(second.pending()).toMatchObject({
        state: ProposalState.Applying,
        code: 'ABCDEF',
      })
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

  it('impede duas instâncias de usarem o mesmo banco', () => {
    const directory = mkdtempSync(join(tmpdir(), 'job-lock-'))

    try {
      const path = join(directory, 'bot.sqlite')

      const unlock = acquireProcessLock(path)

      expect(() => acquireProcessLock(path)).toThrow('Outro processo')
      unlock()
      acquireProcessLock(path)()
    } finally {
      rmSync(directory, {
        recursive: true,
        force: true,
      })
    }
  })
})
