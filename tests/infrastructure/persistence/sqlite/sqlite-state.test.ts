import { SqliteChangeProposalRepository } from '../../../../src/infrastructure/repositories/sqlite/sqlite-change-proposal-repository.js'
import { ChangeProposalFactory } from '../../../../src/domain/change-proposals/factories/change-proposal-factory.js'
import { changeForJob } from '../../../support/fakes.js'
import {
  ProposalKind,
  ProposalState,
} from '../../../../src/domain/change-proposals/proposal-values.js'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { SqliteState } from '../../../../src/infrastructure/persistence/sqlite/sqlite-state.js'
import { job } from '../../../support/fakes.js'
describe('persistência operacional', () => {
  it('mantém propostas, mensagens e histórico entre reinícios e limita histórico', () => {
    const directory = mkdtempSync(join(tmpdir(), 'job-bot-'))

    try {
      const path = join(directory, 'bot.sqlite')

      const first = new SqliteState(path)

      const firstProposals = new SqliteChangeProposalRepository(path)

      const proposal = ChangeProposalFactory.create(
        {
          id: 'proposal-1',
          code: 'ABCDEF',
          kind: ProposalKind.Create,
          scope: 'test',
          change: changeForJob(job, 'app-1'),
        },
        1800000000000,
      )

      proposal.begin('ABCDEF', 1800000000000)
      firstProposals.save(proposal)
      first.remember('Pedido', 'Proposta')
      first.claim('1')
      first.complete('1', 'Resposta')
      firstProposals.close()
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

      const secondProposals = new SqliteChangeProposalRepository(path)

      expect(secondProposals.pending()).toMatchObject({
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
      secondProposals.close()
      second.close()
    } finally {
      rmSync(directory, {
        recursive: true,
        force: true,
      })
    }
  })
})
