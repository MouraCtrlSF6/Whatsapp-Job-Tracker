import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const image = process.env.TRACKER_TEST_IMAGE || 'tracker-bot:deployment'

const name = `tracker-check-${process.pid}-${Date.now()}`

const volumes = ['app', 'data', 'repository'].map((part) => `${name}-${part}`)

const fixtureScript = fileURLToPath(
  new URL('./fixtures/runtime-check.sh', import.meta.url),
)

const deploymentFixture = fileURLToPath(
  new URL('./fixtures/deploy-check.sh', import.meta.url),
)

const deploymentDirectory = fileURLToPath(new URL('../deploy', import.meta.url))

const nodeVersion = readFileSync(
  new URL('../.node-version', import.meta.url),
  'utf8',
).trim()

const mounts = [
  '--mount',
  `type=volume,src=${volumes[0]},dst=/app`,
  '--mount',
  `type=volume,src=${volumes[1]},dst=/var/lib/tracker`,
]

const probe = `
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { DatabaseSync } = require('node:sqlite')
const path = process.env.DATABASE_PATH
assert.equal(fs.existsSync(path + '.lock'), false)
fs.accessSync('dist/api/main.js')
fs.writeFileSync(path + '.lock', String(process.pid))
const db = new DatabaseSync(path)
db.exec('CREATE TABLE IF NOT EXISTS probe (id INTEGER PRIMARY KEY); INSERT INTO probe DEFAULT VALUES')
console.log('rows=' + db.prepare('SELECT COUNT(*) AS count FROM probe').get().count)
const timer = setInterval(() => {}, 1000)
process.on('SIGTERM', () => {
  clearInterval(timer)
  db.close()
  fs.unlinkSync(path + '.lock')
})
`

function docker(argumentsValue) {
  // prettier-ignore
  return execFileSync(
    'docker',
    argumentsValue,
    {
      encoding: 'utf8',
      timeout: 120000,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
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
    '--tmpfs',
    '/tmp:rw,nosuid,nodev,size=16m',
    '--cap-drop',
    'ALL',
    '--security-opt',
    'no-new-privileges',
    '--env',
    'PATH=/app/forbidden-tools:/opt/git/bin:/opt/openssl/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
    ...mounts,
  ]
}

function waitForRows(count) {
  const deadline = Date.now() + 20000

  while (Date.now() < deadline) {
    if (docker(['logs', name]).includes(`rows=${count}`)) {
      return
    }

    // prettier-ignore
    Atomics.wait(
      new Int32Array(new SharedArrayBuffer(4)),
      0,
      0,
      200,
    )
  }

  throw new Error(`Container did not reach rows=${count}`)
}

function readLock() {
  return docker([
    'run',
    '--rm',
    '--network',
    'none',
    '--read-only',
    ...mounts,
    '--entrypoint',
    'cat',
    image,
    '/var/lib/tracker/bot.sqlite.lock',
  ])
}

function checkImage() {
  const check = `
    const assert = require('node:assert/strict')
    const fs = require('node:fs')
    assert.equal(process.version, 'v${nodeVersion}')
    assert.equal(process.getuid(), 1000)
    assert.deepEqual(fs.readdirSync('/app'), [])
    for (const file of ['/app/.env', '/build', '/home/node/.ssh', '/run/secrets/tracker-git-key']) {
      assert.equal(fs.existsSync(file), false)
    }
    assert.throws(() => fs.writeFileSync('/forbidden', 'no'))
    console.log('image-isolation-ok')
  `

  assert.equal(
    docker([
      'run',
      '--rm',
      '--network',
      'none',
      '--read-only',
      '--entrypoint',
      'node',
      image,
      '-e',
      check,
    ]),
    'image-isolation-ok',
  )
  assert.equal(
    docker([
      'run',
      '--rm',
      '--network',
      'none',
      '--entrypoint',
      'git',
      image,
      '--version',
    ]),
    'git version 2.40.0',
  )
  assert.match(
    docker([
      'run',
      '--rm',
      '--network',
      'none',
      '--entrypoint',
      'openssl',
      image,
      'version',
    ]),
    /^OpenSSL 1\.1\.1t /,
  )
  assert.equal(
    docker([
      'run',
      '--rm',
      '--network',
      'none',
      '--user',
      '999:988',
      '--entrypoint',
      'id',
      image,
      '-un',
    ]),
    'tracker',
  )
}

try {
  checkImage()

  console.log(
    docker([
      'run',
      '--rm',
      '--name',
      `${name}-deploy`,
      '--network',
      'none',
      '--user',
      '0:0',
      '--mount',
      `type=bind,src=${deploymentDirectory},dst=/under-test,readonly`,
      '--mount',
      `type=bind,src=${deploymentFixture},dst=/check.sh,readonly`,
      '--entrypoint',
      'sh',
      image,
      '/check.sh',
    ]),
  )

  for (const volume of volumes) {
    docker(['volume', 'create', volume])
  }

  console.log(
    docker([
      'run',
      '--rm',
      '--name',
      `${name}-setup`,
      '--network',
      'none',
      '--read-only',
      '--user',
      '0:0',
      '--tmpfs',
      '/tmp:rw,nosuid,nodev,size=64m',
      '--tmpfs',
      '/run/secrets:rw,nosuid,nodev,size=1m',
      ...mounts,
      '--mount',
      `type=volume,src=${volumes[2]},dst=/fixtures`,
      '--mount',
      `type=bind,src=${fixtureScript},dst=/fixture.sh,readonly`,
      '--entrypoint',
      'sh',
      image,
      '/fixture.sh',
    ]),
  )

  docker([
    'run',
    '-d',
    '--name',
    name,
    ...runtimeArguments(),
    image,
    'node',
    '-e',
    probe,
  ])
  waitForRows(1)

  const before = readLock()

  const second = spawnSync(
    'docker',
    ['run', '--rm', ...runtimeArguments(), image, 'update'],
    { timeout: 30000 },
  )

  assert.equal(second.status, 75)
  assert.equal(readLock(), before)
  docker(['stop', '--time', '10', name])
  assert.equal(
    docker(['inspect', '--format', '{{.State.ExitCode}}', name]),
    '0',
  )
  docker(['start', name])
  waitForRows(2)
  docker(['kill', '--signal', 'KILL', name])
  assert.notEqual(readLock(), '')
  docker(['start', name])
  waitForRows(3)
  docker(['stop', '--time', '10', name])
  docker(['rm', name])
  docker([
    'run',
    '-d',
    '--name',
    name,
    ...runtimeArguments(),
    image,
    'node',
    '-e',
    probe,
  ])
  waitForRows(4)
  docker(['stop', '--time', '10', name])
  assert.equal(
    docker(['inspect', '--format', '{{.State.ExitCode}}', name]),
    '0',
  )
  console.log(
    'Container verified: image isolation, offline Git fixture, safe updates, SQLite persistence, exclusive lock, graceful shutdown, crash recovery and recreation without Git/npm.',
  )
} finally {
  // prettier-ignore
  spawnSync(
    'docker',
    ['rm', '-f', name, `${name}-setup`, `${name}-deploy`],
    { stdio: 'ignore' },
  )

  for (const volume of volumes) {
    // prettier-ignore
    spawnSync(
      'docker',
      ['volume', 'rm', volume],
      { stdio: 'ignore' },
    )
  }
}
