#!/usr/bin/env bash
# Lightsail can prepend a /bin/sh wrapper to launch scripts. Keep the payload
# inside an explicit Bash heredoc so the outer shell never parses Bash options.
/bin/bash <<'TRACKER_BOOTSTRAP_BASH'
set -Eeuo pipefail
umask 027

# Keep this version synchronized with .node-version.
NODE_VERSION=22.23.5
export DEBIAN_FRONTEND=noninteractive

trap 'echo "Tracker bootstrap failed at line $LINENO" >&2' ERR

# Optional public key for the restricted, temporary provisioning connection.
if [ -n "${TRACKER_PROVISIONING_PUBLIC_KEY:-}" ]; then
  install -d -o ubuntu -g ubuntu -m 0700 /home/ubuntu/.ssh
  touch /home/ubuntu/.ssh/authorized_keys
  if ! grep -Fxq "$TRACKER_PROVISIONING_PUBLIC_KEY" /home/ubuntu/.ssh/authorized_keys; then
    printf '%s\n' "$TRACKER_PROVISIONING_PUBLIC_KEY" >> /home/ubuntu/.ssh/authorized_keys
  fi
  chown ubuntu:ubuntu /home/ubuntu/.ssh/authorized_keys
  chmod 0600 /home/ubuntu/.ssh/authorized_keys
fi

apt-get update
apt-get -y -o Dpkg::Options::=--force-confold upgrade
apt-get install -y ca-certificates curl git xz-utils

if ! id tracker >/dev/null 2>&1; then
  useradd --system --user-group --home-dir /var/lib/tracker --shell /usr/sbin/nologin tracker
fi

install -d -o root -g tracker -m 0750 /opt/tracker /etc/tracker /etc/tracker/git
install -d -o tracker -g tracker -m 0700 /var/lib/tracker /var/lib/tracker/whatsapp /var/lib/tracker-runtime

if ! swapon --show=NAME --noheadings | grep -Fxq /swapfile; then
  if [ ! -e /swapfile ]; then
    fallocate -l 1G /swapfile
    chmod 0600 /swapfile
    mkswap /swapfile
  fi
  swapon /swapfile
fi

if ! grep -Eq '^/swapfile[[:space:]]' /etc/fstab; then
  printf '/swapfile none swap sw 0 0\n' >> /etc/fstab
fi

install -d -m 0755 /etc/systemd/journald.conf.d
cat > /etc/systemd/journald.conf.d/tracker.conf <<'JOURNAL'
[Journal]
SystemMaxUse=100M
RuntimeMaxUse=100M
JOURNAL
systemctl restart systemd-journald
journalctl --vacuum-size=100M

case "$(dpkg --print-architecture)" in
  amd64) node_arch=x64 ;;
  arm64) node_arch=arm64 ;;
  *) echo 'Unsupported architecture' >&2; exit 1 ;;
esac

work_dir=$(mktemp -d)
trap 'rm -rf -- "$work_dir"' EXIT
archive="node-v${NODE_VERSION}-linux-${node_arch}.tar.xz"
base_url="https://nodejs.org/dist/v${NODE_VERSION}"
curl --fail --silent --show-error --location --retry 3 "$base_url/$archive" -o "$work_dir/$archive"
curl --fail --silent --show-error --location --retry 3 "$base_url/SHASUMS256.txt" -o "$work_dir/SHASUMS256.txt"
(
  cd "$work_dir"
  grep -F "  $archive" SHASUMS256.txt | sha256sum --check --strict -
)
tar -xJf "$work_dir/$archive" -C /usr/local --strip-components=1 --no-same-owner
test "$(/usr/local/bin/node --version)" = "v$NODE_VERSION"
/usr/local/bin/node --input-type=module -e 'import { DatabaseSync } from "node:sqlite"; const db = new DatabaseSync(":memory:"); db.exec("CREATE TABLE probe (id INTEGER)"); db.close(); console.log("node:sqlite OK")'

cat > /etc/tracker/tracker.env.example <<'ENVIRONMENT'
OPENAI_API_KEY=replace-me
OPENAI_MODEL=replace-with-model-id
LINK_WEB_SEARCH_ENABLED=false
AUTHORIZED_PHONE=replace-with-authorized-phone
WHATSAPP_MODE=self
WHATSAPP_GROUP_ID=
GOOGLE_APPLICATION_CREDENTIALS=/etc/tracker/google-service-account.json
GOOGLE_SPREADSHEET_ID=replace-with-spreadsheet-id
GOOGLE_APPLICATIONS_SHEET_NAME=CandidaturasV2
DATABASE_PATH=/var/lib/tracker/bot.sqlite
WHATSAPP_AUTH_DIR=/var/lib/tracker/whatsapp
ENVIRONMENT
chown root:tracker /etc/tracker/tracker.env.example
chmod 0640 /etc/tracker/tracker.env.example

cat > /etc/systemd/system/tracker.service <<'SERVICE'
[Unit]
Description=Tracker WhatsApp job application bot
Wants=network-online.target
After=network-online.target
ConditionPathExists=/opt/tracker/dist/api/main.js
ConditionPathExists=/etc/tracker/tracker.env
StartLimitIntervalSec=300
StartLimitBurst=5

[Service]
Type=simple
User=tracker
Group=tracker
WorkingDirectory=/opt/tracker
Environment=NODE_ENV=production
EnvironmentFile=/etc/tracker/tracker.env
ExecStart=/usr/local/bin/node /opt/tracker/dist/api/main.js
Restart=on-failure
RestartSec=10
KillSignal=SIGTERM
TimeoutStopSec=120
UMask=0077
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/tracker
ReadOnlyPaths=/tmp /var/tmp
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
RestrictSUIDSGID=true
CapabilityBoundingSet=
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6 AF_NETLINK
StandardOutput=journal
StandardError=journal
SyslogIdentifier=tracker

[Install]
WantedBy=multi-user.target
SERVICE

systemctl daemon-reload
systemctl disable tracker.service
systemd-analyze verify /etc/systemd/system/tracker.service
test "$(systemctl is-active tracker.service || true)" = inactive
test "$(systemctl is-enabled tracker.service || true)" = disabled

install -d -o root -g root -m 0755 /var/lib/tracker-provisioning
{
  printf 'bootstrap=complete\n'
  /usr/local/bin/node --version
  /usr/local/bin/npm --version
  swapon --show
  stat -c '%U:%G %a %n' /opt/tracker /etc/tracker /var/lib/tracker /var/lib/tracker/whatsapp
  systemctl is-active tracker.service || true
  systemctl is-enabled tracker.service || true
} > /var/lib/tracker-provisioning/status.txt
chmod 0644 /var/lib/tracker-provisioning/status.txt
echo 'Tracker VPS bootstrap complete; application is not installed or started.'
TRACKER_BOOTSTRAP_BASH
