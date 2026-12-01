import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { acquireProcessLock } from '../../src/shared-kernel/process-lock.js'
describe('process lock', () => {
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
