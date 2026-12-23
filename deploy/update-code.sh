#!/bin/sh
set -eu
umask 077

test "$(id -u)" -eq 0
test -f /etc/tracker/deploy.env
test -f /opt/tracker/compose.yaml

compose() {
  docker compose --env-file /etc/tracker/deploy.env -f /opt/tracker/compose.yaml "$@"
}

# Leave the bot stopped on failure; the runtime retains the previous release.
compose stop tracker
compose run --rm --no-deps tracker update
compose up -d --pull never --no-deps tracker
