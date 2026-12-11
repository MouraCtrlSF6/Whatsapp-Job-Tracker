#!/bin/sh
# Offline Git/npm fixture: no production credentials or integrations are used.
set -eu

export npm_config_update_notifier=false
export npm_config_offline=true

as_node() {
  runuser -u node -- "$@"
}

runtime() {
  as_node env TRACKER_GIT_REPOSITORY=file:///fixtures/repository /usr/local/bin/tracker-entrypoint "$@"
}

commit() {
  as_node git -C /fixtures/repository add -A
  as_node git -C /fixtures/repository commit -qm "$1"
}

unchanged() {
  test "$(readlink /app/current)" = "$active_link"
  test "$(sha256sum /app/current/.tracker-revision /app/current/dist/api/main.js)" = "$active_hash"
}

mkdir -p /fixtures/repository /var/lib/tracker/whatsapp /run/secrets
chown node:node /app /fixtures /fixtures/repository /var/lib/tracker /var/lib/tracker/whatsapp
mkdir /app/forbidden-tools
cat > /app/forbidden-tools/git <<'SH'
#!/bin/sh
echo 'Unexpected Git/npm invocation while reusing the prepared application.' >&2
exit 97
SH
cp /app/forbidden-tools/git /app/forbidden-tools/npm
chmod 0755 /app/forbidden-tools/git /app/forbidden-tools/npm
printf 'fixture-only\n' > /run/secrets/tracker-git-key
touch /run/secrets/tracker-git-known-hosts
chmod 0644 /run/secrets/tracker-git-key
printf 'database-fixture\n' > /var/lib/tracker/bot.sqlite
printf 'session-fixture\n' > /var/lib/tracker/whatsapp/probe
data_hash=$(sha256sum /var/lib/tracker/bot.sqlite /var/lib/tracker/whatsapp/probe)
as_node git -C /fixtures/repository init -qb master
as_node git -C /fixtures/repository config user.email tracker-test@example.invalid
as_node git -C /fixtures/repository config user.name Tracker-Test
node --version | sed 's/^v//' > /fixtures/repository/.node-version
cat > /fixtures/repository/package.json <<'JSON'
{"name":"tracker-runtime-fixture","version":"1.0.0","type":"module","scripts":{"build":"node build.mjs"}}
JSON
cat > /fixtures/repository/package-lock.json <<'JSON'
{"name":"tracker-runtime-fixture","version":"1.0.0","lockfileVersion":3,"requires":true,"packages":{"":{"name":"tracker-runtime-fixture","version":"1.0.0"}}}
JSON
cat > /fixtures/repository/build.mjs <<'JS'
import { mkdirSync, writeFileSync } from 'node:fs'
mkdirSync('dist/api', { recursive: true })
writeFileSync('dist/api/main.js', 'console.log("revision-A")\n')
JS
commit initial
runtime prepare
initial_link=$(readlink /app/current)
active_link=$initial_link
active_hash=$(sha256sum /app/current/.tracker-revision /app/current/dist/api/main.js)

rm /fixtures/repository/package-lock.json
commit missing-lockfile
if runtime update > /fixtures/install-failure.log 2>&1; then
  echo 'Expected installation failure' >&2
  exit 1
fi
unchanged
echo 'PASS installation failure preserves active release'

as_node git -C /fixtures/repository restore --source=HEAD~1 package-lock.json
printf 'process.exit(42)\n' > /fixtures/repository/build.mjs
commit failing-build
if runtime update > /fixtures/build-failure.log 2>&1; then
  echo 'Expected compilation failure' >&2
  exit 1
fi
unchanged
echo 'PASS compilation failure preserves active release'

cat > /fixtures/repository/build.mjs <<'JS'
import { mkdirSync, writeFileSync } from 'node:fs'
mkdirSync('dist/api', { recursive: true })
writeFileSync('dist/api/main.js', 'console.log("revision-B")\n')
JS
commit successful-update
runtime update
test "$(readlink /app/current)" != "$initial_link"
test -f "/app/$initial_link/dist/api/main.js"
test "$(cat /app/current/.tracker-revision)" = "$(as_node git -C /fixtures/repository rev-parse HEAD)"
grep -q revision-B /app/current/dist/api/main.js
echo 'PASS new commit activated and previous release retained'

active_link=$(readlink /app/current)
active_hash=$(sha256sum /app/current/.tracker-revision /app/current/dist/api/main.js)
runtime update
test "$(readlink /app/current)" != "$active_link"
test "$(sha256sum /app/current/.tracker-revision /app/current/dist/api/main.js)" = "$active_hash"
echo 'PASS repeating the same commit creates a clean prepared release'

active_link=$(readlink /app/current)
as_node flock --exclusive /var/lib/tracker/container.lock sh -c 'touch /fixtures/lock-ready; while [ ! -f /fixtures/lock-release ]; do sleep 0.1; done' &
lock_pid=$!
while [ ! -f /fixtures/lock-ready ]; do sleep 0.1; done
status=0
runtime update > /fixtures/locked-update.log 2>&1 || status=$?
touch /fixtures/lock-release
wait "$lock_pid"
test "$status" -eq 75
unchanged
echo 'PASS update refused while runtime lock is held'

printf '0.0.0\n' > /fixtures/repository/.node-version
commit incompatible-node
status=0
runtime update > /fixtures/node-mismatch.log 2>&1 || status=$?
test "$status" -eq 65
unchanged
echo 'PASS Node mismatch preserves active release'

rm /run/secrets/tracker-git-key
if runtime update > /fixtures/missing-key.log 2>&1; then
  echo 'Expected authentication configuration failure' >&2
  exit 1
fi
unchanged
test "$(sha256sum /var/lib/tracker/bot.sqlite /var/lib/tracker/whatsapp/probe)" = "$data_hash"
test -z "$(find /app -maxdepth 1 -name '.prepare.*' -print)"
test -z "$(find /tmp -maxdepth 1 -name 'tracker-ssh.*' -print)"
echo 'PASS missing key preserves release, data and session; temporary files cleaned'
rm /var/lib/tracker/bot.sqlite
