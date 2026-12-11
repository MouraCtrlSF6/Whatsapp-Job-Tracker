#!/bin/sh
set -eu
umask 077

if [ "${DATABASE_PATH:-}" != /var/lib/tracker/bot.sqlite ]; then
  echo 'DATABASE_PATH must be /var/lib/tracker/bot.sqlite in this container.' >&2
  exit 64
fi

if [ "$#" -eq 0 ]; then
  echo 'A runtime command is required.' >&2
  exit 64
fi

# All container replicas must hold this kernel lock before touching the legacy
# PID lock. Native bot processes must be stopped before switching to Compose.
# --no-fork keeps the lock across exec; the kernel releases it even after SIGKILL.
exec flock --exclusive --nonblock --conflict-exit-code 75 --no-fork \
  /var/lib/tracker/container.lock \
  sh -c '
    if [ -L "${DATABASE_PATH}.lock" ]; then
      echo "Refusing a symbolic link for the application lock." >&2
      exit 64
    fi
    rm -f -- "${DATABASE_PATH}.lock"
    exec /usr/local/bin/tracker-runtime "$@"
  ' tracker-runtime "$@"
