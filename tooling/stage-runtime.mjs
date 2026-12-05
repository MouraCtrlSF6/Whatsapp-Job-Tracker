import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import { resolve, join } from 'node:path'
import { backup, DatabaseSync } from 'node:sqlite'
import { clearInterval, setInterval } from 'node:timers'
import { parse } from 'dotenv'
import { readConfig } from '../dist/shared-kernel/config.js'
import { acquireProcessLock } from '../dist/shared-kernel/process-lock.js'

const environment = parse(readFileSync('.env'))

const configuration = readConfig(environment)

const destination = resolve(process.argv[2] || '')

const secretsRoot = resolve('secrets')

if (
  !destination.startsWith(secretsRoot + '\\') &&
  !destination.startsWith(secretsRoot + '/')
) {
  throw new Error(
    'Runtime staging must be inside the ignored secrets directory.',
  )
}

if (existsSync(destination)) {
  throw new Error('Use a new staging directory to preserve previous backups.')
}

const release = acquireProcessLock(configuration.databasePath)

function assertCompatible(database) {
  const integrity = database.prepare('PRAGMA quick_check').get()

  if (Object.values(integrity)[0] !== 'ok') {
    throw new Error('SQLite integrity check failed.')
  }

  const legacy = database
    .prepare("SELECT 1 FROM settings WHERE key='pending'")
    .get()

  const pending = database
    .prepare('SELECT version FROM change_proposals WHERE slot=1')
    .get()

  if (legacy || (pending && pending.version !== 2)) {
    throw new Error(
      'Resolve incompatible proposals in their original version before deployment.',
    )
  }
}

function writeEnvironment() {
  const deployed = {
    ...environment,
    GOOGLE_APPLICATION_CREDENTIALS: '/run/secrets/google-service-account.json',
    DATABASE_PATH: '/var/lib/tracker/bot.sqlite',
    WHATSAPP_AUTH_DIR: '/var/lib/tracker/whatsapp',
  }

  const serialized = Object.entries(deployed)
    .filter(([key]) => /^[A-Z][A-Z0-9_]*$/.test(key))
    .map(
      ([key, value]) =>
        `${key}=${JSON.stringify(value).replace(/\$/g, () => '$$')}`,
    )
    .join('\n')

  writeFileSync(
    join(destination, 'tracker.env'),
    serialized + '\n',
    {
      mode: 0o600,
    }
  )
}

try {
  mkdirSync(join(destination, 'data'), {
    recursive: true,
    mode: 0o700,
  })

  const database = new DatabaseSync(configuration.databasePath, {
    readOnly: true,
  })

  try {
    assertCompatible(database)
    await backup(database, join(
      destination,
      'data',
      'bot.sqlite'
    ))
  } finally {
    database.close()
  }

  cpSync(
    configuration.authDirectory,
    join(
      destination,
      'data',
      'whatsapp'
    ),
    {
      recursive: true,
    }
  )
  cpSync(
    resolve(environment.GOOGLE_APPLICATION_CREDENTIALS),
    join(destination, 'google-service-account.json'),
  )
  writeEnvironment()
  console.log(
    'Runtime backup staged. Source process lock remains held until this process is stopped.',
  )

  const keepAlive = setInterval(() => {}, 1000)

  const stop = () => {
    clearInterval(keepAlive)
    process.stdin.pause()
    release()
  }

  process.stdin.resume()
  process.stdin.once('data', stop)
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
} catch (error) {
  release()

  throw error
}
