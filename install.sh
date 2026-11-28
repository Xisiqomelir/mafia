#!/usr/bin/env bash
# Fresh installation or cumulative upgrade on Debian/Ubuntu with systemd.
set -Eeuo pipefail
src=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
origin=${1:-}; mode=${2:-}; port=${MAFIA_PORT:-3211}
if [[ $EUID -ne 0 || ! $origin =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?$ || ( -n $mode && $mode != --local-only ) || $# -gt 2 ]]; then
  echo 'Usage (as root): bash install.sh https://example.com [--local-only]' >&2; exit 2
fi
if [[ ! $port =~ ^[0-9]{1,5}$ ]] || (( 10#$port < 1024 || 10#$port > 65535 )); then echo 'Invalid MAFIA_PORT' >&2; exit 2; fi
for c in node npm curl sha256sum systemctl runuser getent groupadd useradd realpath; do command -v "$c" >/dev/null || { echo "Missing prerequisite: $c" >&2; exit 2; }; done
node -e 'const [a,b]=process.versions.node.split(".").map(Number);if(a<22||(a===22&&b<13)){console.error("Node 22.13+ required");process.exit(1)};require("node:sqlite")'
nodebin=$(realpath "$(command -v node)")
case "$nodebin" in /root/*|/home/*|/tmp/*) echo 'Install Node system-wide; the service cannot read a home-directory Node binary.' >&2; exit 2;; esac
# Keep the stable application and DB paths independent of the source checkout.
app=/opt/mafia/app; data=/var/lib/mafia; unit=/etc/systemd/system/mafia.service
getent group mafia >/dev/null || groupadd --system mafia
id mafia >/dev/null 2>&1 || useradd --system --gid mafia --home-dir "$data" --shell /usr/sbin/nologin mafia
[[ $(id -gn mafia) == mafia ]] || { echo 'Existing mafia user must have primary group mafia' >&2; exit 2; }
install -d -o root -g mafia -m 750 /opt/mafia
install -d -o mafia -g mafia -m 700 "$data"
stage=$(mktemp -d /opt/mafia/.stage-XXXXXXXX); backup=''; changed=0; saved_app=0; installed_app=0; unit_changed=0; data_saved=0; new_started=0; old_active=0; old_enabled=0
rollback(){
  rc=$?; trap - EXIT; set +e
  if (( rc != 0 && changed )); then
    echo "Installation failed. Restoring previous service and files from $backup" >&2
    systemctl stop mafia.service
    if (( installed_app )); then mv "$app" "$backup/failed-app"; fi
    if (( saved_app )); then mv "$backup/app" "$app"; fi
    if (( unit_changed )); then
      systemctl disable mafia.service >/dev/null 2>&1
      if [[ -f $backup/mafia.service ]]; then cp -a "$backup/mafia.service" "$unit"; else rm -f "$unit"; fi
    fi
    if (( data_saved && new_started )); then mv "$data" "$backup/failed-data"; cp -a "$backup/data" "$data"; fi
    systemctl daemon-reload
    if (( old_enabled )); then systemctl enable mafia.service; fi
    if (( old_active )); then systemctl start mafia.service; fi
  elif (( rc != 0 )); then echo 'Preflight failed; the existing service was not stopped or replaced.' >&2; fi
  if [[ -n $stage && -d $stage ]]; then rm -rf "$stage"; fi
  exit "$rc"
}
trap rollback EXIT
cp -a "$src/engine" "$src/transport" "$src/deploy" "$stage/"
# Never reuse an old node_modules tree. Exact version is pinned in package.json.
rm -rf "$stage/transport/node_modules"
(cd "$stage/transport"; if [[ -f package-lock.json ]]; then npm ci --omit=dev --ignore-scripts --no-audit --no-fund; else npm install --omit=dev --ignore-scripts --no-audit --no-fund; fi)
chown -R root:mafia "$stage"; find "$stage" -type d -exec chmod 750 {} +; find "$stage" -type f -exec chmod 640 {} +
(cd "$stage"
runuser -u mafia -- "$nodebin" --test "$stage/engine/engine.test.mjs" "$stage/engine/narrative.test.mjs" "$stage/engine/cinema.test.mjs" "$stage/engine/recruitment.test.mjs" "$stage/engine/pacing.test.mjs" "$stage/engine/ending.test.mjs" "$stage/engine/v08.test.mjs" "$stage/engine/v09.test.mjs" "$stage/transport/ui/ui.test.mjs"
runuser -u mafia -- "$nodebin" "$stage/transport/smoke.mjs"
runuser -u mafia -- "$nodebin" "$stage/transport/release-smoke.mjs"
runuser -u mafia -- "$nodebin" "$stage/transport/ws-test.mjs"
)
# Test first, then stop the service and make an offline SQLite/WAL backup.
backup=$(mktemp -d /root/mafia-v09-backup-XXXXXXXX)
if [[ -f $unit ]]; then cp -a "$unit" "$backup/mafia.service"; fi
if systemctl is-active --quiet mafia.service; then old_active=1; fi
if systemctl is-enabled --quiet mafia.service; then old_enabled=1; fi
changed=1
if [[ $(systemctl show -p LoadState --value mafia.service) != not-found ]]; then systemctl stop mafia.service; fi
cp -a "$data" "$backup/data"; data_saved=1
if [[ -e $app ]]; then mv "$app" "$backup/app"; saved_app=1; fi
mv "$stage" "$app"; stage=''; installed_app=1
cat > "$backup/new.service" <<UNIT
[Unit]
Description=MAFIA game transport
After=network.target
[Service]
Type=simple
User=mafia
Group=mafia
WorkingDirectory=$app/transport
Environment=PORT=$port
Environment=PUBLIC_ORIGIN=$origin
Environment=DB_PATH=$data/lobbies.sqlite
Environment=ENGINE_DIR=$app/engine
ExecStart=$nodebin $app/transport/server.mjs
Restart=on-failure
RestartSec=3
UMask=0077
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=$data
[Install]
WantedBy=multi-user.target
UNIT
unit_changed=1; install -o root -g root -m 644 "$backup/new.service" "$unit"
systemctl daemon-reload; new_started=1; systemctl start mafia.service
localbase="http://127.0.0.1:$port"
ready=0
for i in $(seq 1 30); do if curl -fsS --max-time 2 "$localbase/mafia/" >/dev/null 2>&1; then ready=1;break;fi;sleep 1;done
[[ $ready == 1 ]]
bash "$app/deploy/verify.sh" "$localbase"
"$nodebin" "$app/transport/verify-live.mjs" "$localbase" "$origin"
if [[ $mode != --local-only ]]; then
  bash "$app/deploy/verify.sh" "$origin"
  "$nodebin" "$app/transport/verify-live.mjs" "$origin" "$origin"
fi
systemctl is-active --quiet mafia.service; systemctl enable mafia.service
changed=0
if [[ $mode == --local-only ]]; then echo "MAFIA v0.9.0 installed; LOCAL verification only. Public HTTPS not verified. Backup: $backup"; else echo "MAFIA v0.9.0 online at $origin/mafia/ (local and public HTTP/WS verified). Backup: $backup"; fi
