import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { chownSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const image = process.env.TRACKER_TEST_IMAGE || 'tracker-bot:deployment'

const fixtureDirectory = mkdtempSync(join(tmpdir(), 'tracker-image-check-'))

const containerName = `tracker-check-${process.pid}`

const fixture = `
import { DatabaseSync } from 'node:sqlite'
import { acquireProcessLock } from './dist/shared-kernel/process-lock.js'
const release = acquireProcessLock(process.env.DATABASE_PATH)
const db = new DatabaseSync(process.env.DATABASE_PATH)
db.exec('CREATE TABLE IF NOT EXISTS probe (id INTEGER PRIMARY KEY); INSERT INTO probe DEFAULT VALUES')
console.log('rows=' + db.prepare('SELECT COUNT(*) AS count FROM probe').get().count)
const interval = setInterval(() => {}, 1000)
process.on('SIGTERM', () => { clearInterval(interval); db.close(); release() })
`

function docker(argumentsValue) {
  return execFileSync(
    'docker',
    argumentsValue,
    {
      encoding: 'utf8',
      timeout: 120000,
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  ).trim()
}

function runtimeArguments() {
  return [
    '--network',
    'none',
    '--read-only',
    '--user',
    '1000:1000',
    '--init',
    '--mount',
    `type=bind,src=${fixtureDirectory},dst=/var/lib/tracker`,
  ]
}

function waitForRows(count) {
  const deadline = Date.now() + 30000

  while (Date.now() < deadline) {
    if (docker(['logs', containerName]).includes(`rows=${count}`)) {
      return
    }

    Atomics.wait(
      new Int32Array(new SharedArrayBuffer(4)),
      0,
      0,
      200
    )
  }

  throw new Error(`Container did not reach rows=${count}`)
}

function checkExclusiveLock() {
  const lockPath = join(fixtureDirectory, 'bot.sqlite.lock')

  const before = readFileSync(lockPath, 'utf8')

  const second = spawnSync(
    'docker',
    [
      'run',
      '--rm',
      ...runtimeArguments(),
      image,
      'node',
      '-e',
      'process.exit(0)',
    ],
    { timeout: 30000 },
  )

  assert.equal(second.status, 75)
  assert.equal(readFileSync(lockPath, 'utf8'), before)
}

function checkImageIsolation() {
  const probe = `
    const fs = require('node:fs')
    const assert = require('node:assert/strict')
    for (const file of ['/app/.env', '/app/src', '/app/secrets', '/app/data', '/app/node_modules/typescript']) {
      assert.equal(fs.existsSync(file), false, file + ' must not be in the image')
    }
    assert.throws(() => fs.writeFileSync('/app/forbidden', 'no'))
    assert.equal(process.getuid(), 1000)
    console.log('image-isolation-ok')
  `

  assert.equal(
    docker([
      'run',
      '--rm',
      ...runtimeArguments(),
      '--entrypoint',
      'node',
      image,
      '-e',
      probe,
    ]),
    'image-isolation-ok',
  )
}

try {
  assert.equal(
    process.platform,
    'linux',
    'Run this verification on the Linux Docker host',
  )
  chownSync(
    fixtureDirectory,
    1000,
    1000
  )
  docker([
    'run',
    '-d',
    '--name',
    containerName,
    ...runtimeArguments(),
    image,
    'node',
    '--input-type=module',
    '-e',
    fixture,
  ])
  waitForRows(1)
  checkExclusiveLock()
  docker(['stop', '--time', '120', containerName])
  assert.throws(() => readFileSync(join(fixtureDirectory, 'bot.sqlite.lock')))
  docker(['start', containerName])
  waitForRows(2)
  docker(['kill', '--signal', 'KILL', containerName])
  assert.ok(readFileSync(join(fixtureDirectory, 'bot.sqlite.lock')))
  docker(['start', containerName])
  waitForRows(3)
  docker(['stop', '--time', '120', containerName])
  checkImageIsolation()
  console.log(
    'Container verified: SQLite persistence, exclusive lock, graceful shutdown, crash recovery and image isolation.',
  )
} finally {
  spawnSync(
    'docker',
    ['rm', '-f', containerName],
    { stdio: 'ignore' }
  )
  rmSync(fixtureDirectory, {
    recursive: true,
    force: true,
  })
}
