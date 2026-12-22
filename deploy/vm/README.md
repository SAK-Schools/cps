# City Parents on the Sir Apollo VM

Production runs on the Sir Apollo VM (`srapollovm`, reached over the WireGuard VPN with `ssh sak`),
as the Docker project `city-parents` in `/srv/projects/city-parents` (a clone of this repo).

| Container | What it does | Reachable at |
|---|---|---|
| `db` | PostgreSQL 18 (as on Railway), volume `city-parents_pgdata` | inside the project network only |
| `api` | NestJS API; runs `prisma migrate deploy` and the idempotent seed on start | `http://api:4000` inside the network only |
| `web` | Next.js; proxies `/api/*` to the API | `127.0.0.1:4200`, for the Cloudflare tunnel |

The public address `cityparentsschool.co.ug` (and `www.`) is a route on the Cloudflare tunnel
`cityparents-work` (service `cloudflared-cityparents` on the server) to `http://127.0.0.1:4200`.

## Updates

Pushing to `main` is all it takes. `city-parents-deploy.timer` checks GitHub every 2 minutes and runs
`deploy/vm/deploy.sh`, which backs up the database, builds the new images while the old containers
keep serving, swaps them and waits for both health checks. If either check fails, it puts the
previous images back. A commit that failed is not retried; the next push is.

```
ssh sak 'journalctl -u city-parents-deploy -n 50 --no-pager'                     # last deploys
ssh sak '/srv/projects/city-parents/deploy/vm/deploy.sh --force'                  # rebuild now
ssh sak 'cd /srv/projects/city-parents && docker compose -p city-parents -f deploy/vm/compose.yml --env-file .env.vm ps'
```

Builds run on 1 CPU, so a deploy takes roughly 10 to 20 minutes from push to live.

## Backups

`city-parents-backup.timer` dumps the database every night at 02:30, and every deploy dumps it
first. Files: `/srv/projects/backups/city-parents/cps-*.dump`, newest 14 kept. Restore instructions
are at the top of `backup.sh`.

## Settings

`/srv/projects/city-parents/.env.vm` (never committed) holds `POSTGRES_PASSWORD` and the API's
variables (JWT secrets, `SEED_ADMIN_*`, `MAIL_INBOUND_SECRET`, `BREVO_API_KEY`, `CLOUDINARY_*`, ...).
After editing it, run `deploy.sh --force` or `docker compose ... up -d` so the containers pick it up.
Most integrations (Brevo, Cloudinary, email) are set in Admin, Integrations and stored in the database.

## Moving the data off Railway

`sync-from-railway.sh` (laptop, Railway CLI logged in) replaces the server database with a fresh copy of
Railway's, after backing the server one up, and checks every table's row count. Used for the switch on 22 Dec 2026;
it now refuses to run, because the server holds the live data.

## One-time server setup

`server-setup.sh` (owner, sudo) creates the folders and installs the systemd units in `systemd/`.
The timers do nothing until `/srv/projects/city-parents/.deploy/enabled` exists.
