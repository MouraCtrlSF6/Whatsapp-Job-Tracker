#!/bin/sh
set -eu
umask 077

test "$(id -u)" -eq 0
image=${1:?Pass the ECR image digest}
case "$image" in
  987653905830.dkr.ecr.sa-east-1.amazonaws.com/tracker-bot@sha256:*) ;;
  *) echo 'Unexpected image repository; deployment refused.' >&2; exit 64 ;;
esac
digest=${image##*@sha256:}
test "${#digest}" -eq 64
case "$digest" in *[!a-f0-9]*) exit 64 ;; esac

test -f /etc/tracker/tracker.env
test -f /etc/tracker/google-service-account.json
test -d /var/lib/tracker/whatsapp
test -f /var/lib/tracker/bot.sqlite
test -f /opt/tracker/compose.yaml
test -f /etc/tracker/git/tracker
test -f /etc/tracker/git/known_hosts
test "$(systemctl is-active tracker.service || true)" != active

install -d -o tracker -g tracker -m 0700 /var/lib/tracker-runtime

auth_dir=$(mktemp -d /run/tracker-ecr.XXXXXX)
metadata=
trap 'docker --config "$auth_dir" logout 987653905830.dkr.ecr.sa-east-1.amazonaws.com >/dev/null 2>&1 || true; rm -f -- "$auth_dir/config.json"; rmdir -- "$auth_dir"; if [ -n "$metadata" ]; then rm -f -- "$metadata"; fi' EXIT

# A pull-only ECR password is supplied over SSH stdin. AWS access keys are never
# stored on this host. Discard the password before starting the application.
docker --config "$auth_dir" login --username AWS --password-stdin 987653905830.dkr.ecr.sa-east-1.amazonaws.com
docker --config "$auth_dir" pull "$image"
docker --config "$auth_dir" logout 987653905830.dkr.ecr.sa-east-1.amazonaws.com >/dev/null

if [ -f /etc/tracker/deploy.env ]; then
  cp -p /etc/tracker/deploy.env /etc/tracker/deploy.previous.env
fi
metadata=$(mktemp /etc/tracker/deploy.env.XXXXXX)
printf 'TRACKER_IMAGE=%s\nTRACKER_UID=%s\nTRACKER_GID=%s\n' "$image" "$(id -u tracker)" "$(id -g tracker)" > "$metadata"
chmod 0600 "$metadata"
docker compose --env-file "$metadata" -f /opt/tracker/compose.yaml config --quiet
docker compose --env-file "$metadata" -f /opt/tracker/compose.yaml pull --policy missing memcached
# A prepared checkout survives image changes. On first deployment, clone and
# compile without starting WhatsApp; retain the old metadata if preparation fails.
if [ -f /etc/tracker/deploy.env ]; then
  docker compose --env-file /etc/tracker/deploy.env -f /opt/tracker/compose.yaml stop tracker
fi
docker compose --env-file "$metadata" -f /opt/tracker/compose.yaml run --rm --no-deps tracker prepare
docker compose --env-file "$metadata" -f /opt/tracker/compose.yaml up -d --pull never --wait --wait-timeout 60 memcached
mv -- "$metadata" /etc/tracker/deploy.env
systemctl disable tracker.service
docker compose --env-file /etc/tracker/deploy.env -f /opt/tracker/compose.yaml up -d --pull never --no-deps tracker
docker compose --env-file /etc/tracker/deploy.env -f /opt/tracker/compose.yaml ps
