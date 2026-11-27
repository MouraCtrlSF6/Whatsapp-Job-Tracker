import {
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'

import { dirname } from 'node:path'

import { hostname } from 'node:os'

function removeStaleLock(path: string): void {
  const owner = JSON.parse(readFileSync(path, 'utf8')) as {
    pid?: number
    host?: string
  }

  if (
    owner.host !== hostname() ||
    !Number.isSafeInteger(owner.pid) ||
    owner.pid! <= 0
  ) {
    throw new Error(
      'Lock inválido ou de outro host; verifique antes de removê-lo.',
    )
  }

  try {
    process.kill(owner.pid!, 0)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ESRCH') {
      unlinkSync(path)

      return
    }
  }

  throw new Error('Outro processo do bot já usa este banco.')
}

function acquireProcessLock(databasePath: string): () => void {
  mkdirSync(dirname(databasePath), { recursive: true })

  const path = `${databasePath}.lock`

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const descriptor = openSync(
        path,
        'wx',
        0o600,
      )

      try {
        writeFileSync(
          descriptor,
          JSON.stringify({
            pid: process.pid,
            host: hostname(),
          }),
        )
      } finally {
        closeSync(descriptor)
      }

      return () => unlinkSync(path)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
        throw error
      }

      removeStaleLock(path)
    }
  }

  throw new Error('Não foi possível reservar o banco.')
}

export { acquireProcessLock }
