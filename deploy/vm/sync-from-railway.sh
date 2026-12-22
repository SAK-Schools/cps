#!/usr/bin/env bash
# Copy the live Railway database onto the server, replacing the server's data. For the move off
# Railway only: run it right before the DNS switch so nothing written on Railway is left behind.
#
# Run from the laptop, in the repo, with the Railway CLI logged in and linked to
# extraordinary-liberation / production, and the VPN up (ssh sak works):
#   bash deploy/vm/sync-from-railway.sh
#
# Steps: back up the server database → dump Railway (over `railway ssh`) → stop the server API →
# drop and reload the schema in ONE transaction (any error leaves the old data) → start the API →
# compare every table's row count with Railway's.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

# Since the DNS switch (22 Dec 2026) the server holds the live data and Railway's is stale:
# copying Railway over it would throw away everything entered since. Refuse unless the
# public site is still served by Railway.
if ! curl -4 -sI -m 20 https://cityparentsschool.co.ug/ | grep -qi '^x-railway'; then
  echo "cityparentsschool.co.ug is no longer served by Railway: the server's data is the live data." >&2
  echo "Refusing to overwrite it with Railway's copy. Nothing changed." >&2
  exit 1
fi
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
umask 077
D='cd /srv/projects/city-parents'
C='docker compose -p city-parents -f deploy/vm/compose.yml --env-file .env.vm'
ts="$(date -u +%Y%m%d-%H%M%S)"

echo "== 1. Backing up the server database"
ssh -o BatchMode=yes sak "cd /srv/projects/city-parents && deploy/vm/backup.sh pre-railway-sync"

echo "== 2. Dumping Railway"
railway ssh -s Postgres -- 'pg_dump -U postgres -d railway --no-owner --no-acl | gzip -9 | base64 -w 0; echo; echo DUMP_END' \
  < /dev/null 2>/dev/null > "$work/dump.b64"
grep -q DUMP_END "$work/dump.b64" || { echo "Railway dump incomplete; server unchanged." >&2; exit 1; }
grep -v -e DUMP_END -e '^Using SSH' "$work/dump.b64" | tr -d '\r\n ' | base64 -d > "$work/dump.sql.gz"
gunzip -t "$work/dump.sql.gz"
tables="$(zcat "$work/dump.sql.gz" | grep -c '^COPY ')"
zcat "$work/dump.sql.gz" | awk '/^COPY /{t=$2; n=0; next} /^\\\.$/{print t, n; t=""} t!=""{n++}' | sort > "$work/railway.counts"
echo "Railway dump: $tables tables, $(awk '{s+=$2} END{print s}' "$work/railway.counts") rows."
scp -q "$work/dump.sql.gz" "sak:/srv/projects/backups/city-parents/railway-$ts.sql.gz"

echo "== 3. Loading it on the server"
ssh -o BatchMode=yes sak "set -e; $D; $C stop api >/dev/null
  f=/srv/projects/backups/city-parents/railway-$ts.sql.gz
  if { echo 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;'; zcat \$f; } |
       $C exec -T db psql -q -v ON_ERROR_STOP=1 -1 -U cps -d cityparents >/dev/null 2>.deploy/sync.err; then
    echo 'Loaded.'
  else
    echo 'Load FAILED; the previous data is unchanged:' >&2; tail -5 .deploy/sync.err >&2
    $C start api >/dev/null; exit 1
  fi
  $C start api >/dev/null"

echo "== 4. Comparing row counts"
q="$(awk '{printf "%sselect $$%s$$, count(*) from %s", (NR>1?" union all ":""), $1, $1}' "$work/railway.counts");"
printf '%s\n' "$q" | ssh -o BatchMode=yes sak "$D && $C exec -T db psql -U cps -d cityparents -tA -F' '" | sort > "$work/server.counts"
if diff "$work/railway.counts" "$work/server.counts"; then
  echo "All $(wc -l < "$work/server.counts") tables match."
else
  echo "Row counts differ (above); the pre-sync backup is in /srv/projects/backups/city-parents." >&2; exit 1
fi
for i in $(seq 1 24); do
  ssh -o BatchMode=yes sak 'curl -sf -o /dev/null -H "Host: cityparentsschool.co.ug" http://127.0.0.1:4200/api/health' && { echo "API healthy. Done."; exit 0; }
  sleep 5
done
echo "API did not report healthy; check: ssh sak '$D && $C logs --tail 50 api'" >&2; exit 1
