#!/usr/bin/env bash
# Owner, sudo, once:  sudo bash ~/city-parents-incoming/server-setup.sh
#
# Prepares the Sir Apollo VM to host City Parents School (cityparentsschool.co.ug):
#   1. creates /srv/projects/city-parents and /srv/projects/backups/city-parents, owned by srapollo;
#   2. installs four systemd units, run as srapollo (not root):
#        city-parents-deploy.timer  every 2 min: deploy when GitHub main has a new commit
#        city-parents-backup.timer  daily 02:30: database backup (newest 14 kept)
#      Both do nothing until /srv/projects/city-parents/.deploy/enabled exists, which is
#      created after the first deploy has been checked.
# Not touched: SAK Staffing, the SAK website, nginx, the Cloudflare tunnels, the firewall.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Run it with sudo." >&2; exit 1; }
mountpoint -q /srv/projects || { echo "/srv/projects is not mounted; nothing changed." >&2; exit 1; }
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
for u in city-parents-deploy.service city-parents-deploy.timer city-parents-backup.service city-parents-backup.timer; do
  [ -f "$here/systemd/$u" ] || { echo "Missing $here/systemd/$u; nothing changed." >&2; exit 1; }
done

install -d -o srapollo -g srapollo -m 750 /srv/projects/city-parents
install -d -m 755 /srv/projects/backups 2>/dev/null || true
install -d -o srapollo -g srapollo -m 700 /srv/projects/backups/city-parents

for u in city-parents-deploy.service city-parents-deploy.timer city-parents-backup.service city-parents-backup.timer; do
  install -m 644 "$here/systemd/$u" "/etc/systemd/system/$u"
done
systemctl daemon-reload
systemctl enable --now city-parents-deploy.timer city-parents-backup.timer

ls -ld /srv/projects/city-parents /srv/projects/backups/city-parents
systemctl list-timers --no-pager 'city-parents-*'
echo "Unchanged: staffing timer $(systemctl is-active project-deploy@sak-staffing.timer), nginx $(systemctl is-active nginx), tunnels $(systemctl is-active cloudflared cloudflared-sak-website cloudflared-cityparents | tr '\n' ' ')"
echo "Done: City Parents folders and timers ready."
