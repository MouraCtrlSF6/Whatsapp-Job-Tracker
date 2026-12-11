#!/bin/sh
set -eu

# Exercise the administrative script in an isolated container with fake CLIs.
getent passwd tracker > /dev/null
getent group tracker > /dev/null
mkdir -p /test/bin /etc/tracker/git /opt/tracker /var/lib/tracker/whatsapp
touch /etc/tracker/tracker.env /etc/tracker/google-service-account.json
touch /etc/tracker/git/tracker /etc/tracker/git/known_hosts
touch /var/lib/tracker/bot.sqlite /opt/tracker/compose.yaml
cat > /test/bin/docker <<'SH'
#!/bin/sh
echo "$*" >> /test/operations
case "$*" in
  *' login '*) cat > /dev/null ;;
  *' run --rm --no-deps tracker prepare')
    if [ "${FAIL_PREPARE:-0}" = 1 ]; then exit 42; fi
    ;;
  *' run --rm --no-deps tracker update')
    if [ "${FAIL_UPDATE:-0}" = 1 ]; then exit 43; fi
    ;;
esac
SH
cat > /test/bin/systemctl <<'SH'
#!/bin/sh
if [ "$1" = is-active ]; then echo inactive; exit 3; fi
SH
chmod 0755 /test/bin/docker /test/bin/systemctl
export PATH="/test/bin:$PATH"
image=987653905830.dkr.ecr.sa-east-1.amazonaws.com/tracker-bot@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
printf 'TRACKER_IMAGE=old-image\nTRACKER_UID=1000\nTRACKER_GID=1000\n' > /etc/tracker/deploy.env
printf 'fixture-token\n' > /test/token

status=0
FAIL_PREPARE=1 sh /under-test/update-container.sh "$image" < /test/token || status=$?
test "$status" -eq 42
grep -q '^TRACKER_IMAGE=old-image$' /etc/tracker/deploy.env
if grep -q 'up -d' /test/operations; then exit 1; fi
test -z "$(find /etc/tracker -name 'deploy.env.*' -print)"
echo 'PASS failed preparation retains active metadata and never starts the bot'

: > /test/operations
FAIL_PREPARE=0 sh /under-test/update-container.sh "$image" < /test/token
grep -q "^TRACKER_IMAGE=$image$" /etc/tracker/deploy.env
grep -q '^TRACKER_IMAGE=old-image$' /etc/tracker/deploy.previous.env
awk '/stop tracker$/ {stopped=NR} /run --rm --no-deps tracker prepare$/ {prepared=NR} /up -d/ {started=NR} END {exit !(stopped > 0 && stopped < prepared && prepared < started)}' /test/operations
test -z "$(find /run -maxdepth 1 -name 'tracker-ecr.*' -print)"
echo 'PASS deployment stops, prepares, then starts; metadata backup and token cleanup verified'

: > /test/operations
status=0
FAIL_UPDATE=1 sh /under-test/update-code.sh || status=$?
test "$status" -eq 43
if grep -q 'up -d' /test/operations; then exit 1; fi
echo 'PASS code update failure leaves the bot stopped'

: > /test/operations
FAIL_UPDATE=0 sh /under-test/update-code.sh
awk '/stop tracker$/ {stopped=NR} /run --rm --no-deps tracker update$/ {updated=NR} /up -d/ {started=NR} END {exit !(stopped > 0 && stopped < updated && updated < started)}' /test/operations
echo 'PASS code update wrapper stops, updates, then starts'
