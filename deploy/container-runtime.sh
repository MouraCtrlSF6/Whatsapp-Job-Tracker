#!/bin/sh
set -eu
umask 077

repository=${TRACKER_GIT_REPOSITORY:-git@github.com:MouraCtrlSF6/Whatsapp-Job-Tracker.git}
reference=${TRACKER_GIT_REF:-master}
work_dir=
ssh_dir=

cleanup() {
  if [ -n "$work_dir" ]; then
    rm -rf -- "$work_dir"
  fi

  if [ -n "$ssh_dir" ]; then
    rm -rf -- "$ssh_dir"
  fi
}

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if [ "$1" = update ] || [ ! -s /app/current/.tracker-revision ]; then
  test -r /run/secrets/tracker-git-key
  test -r /run/secrets/tracker-git-known-hosts
  work_dir=$(mktemp -d /app/.prepare.XXXXXX)
  ssh_dir=$(mktemp -d /tmp/tracker-ssh.XXXXXX)

  # Windows bind mounts do not preserve SSH private-key permissions. Keep the
  # restricted copy in /tmp (tmpfs), never in the persistent application volume.
  cp /run/secrets/tracker-git-key "$ssh_dir/key"
  chmod 0600 "$ssh_dir/key"
  export GIT_TERMINAL_PROMPT=0
  export GIT_SSH_COMMAND="ssh -i $ssh_dir/key -o IdentitiesOnly=yes -o IdentityAgent=none -o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=/run/secrets/tracker-git-known-hosts -o GlobalKnownHostsFile=/dev/null -o ConnectTimeout=15"

  git clone --depth 1 --branch "$reference" -- "$repository" "$work_dir/repository"
  cd "$work_dir/repository"

  required_node=$(tr -d '\r\n' < .node-version)
  if [ "$(node --version)" != "v$required_node" ]; then
    echo 'The repository .node-version does not match the container Node.js version.' >&2
    exit 65
  fi

  export npm_config_cache=/app/.npm
  npm ci --include=dev --no-audit --no-fund
  npm run build
  npm prune --omit=dev --no-audit --no-fund
  test -f dist/api/main.js

  revision=$(git rev-parse HEAD)
  printf '%s\n' "$revision" > .tracker-revision
  release_name="$revision-${work_dir##*.}"
  mkdir -p /app/releases
  cd /app
  mv -T -- "$work_dir/repository" "/app/releases/$release_name"
  ln -s "releases/$release_name" "$work_dir/current"
  # Both paths are on /app: rename replaces the symlink atomically only after
  # installation and compilation succeed. Retain the previous release.
  mv -Tf -- "$work_dir/current" /app/current
  echo "Tracker prepared: $revision"
fi

cleanup
trap - EXIT INT TERM
unset GIT_SSH_COMMAND GIT_TERMINAL_PROMPT
cd /app/current

case "$1" in
  prepare|update)
    printf 'Tracker ready: %s\n' "$(cat .tracker-revision)"
    exit 0
    ;;
  start)
    shift
    exec node dist/api/main.js "$@"
    ;;
  *)
    exec "$@"
    ;;
esac
