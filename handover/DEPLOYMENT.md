# Qynesis BOS: deployment and operations guide

This guide is for the person who puts BOS live at **bos.qynesis.com** and keeps it running. It assumes some comfort
with a Linux shell and DNS settings, but no knowledge of the code.

The tested setup is one VPS running Docker. Everything BOS needs runs in containers on that server: the app, its own
PostgreSQL database, its own file storage (RustFS, S3-compatible), a scheduler and a nightly backup job. HTTPS is
handled by a reverse proxy on the host (Caddy is the simplest).

What is planned but not built yet is listed in [FEATURE-BACKLOG.md](FEATURE-BACKLOG.md).

---

## 1. Before you start

| You need | Notes |
| --- | --- |
| A VPS | Ubuntu 24.04 LTS, at least 2 vCPU, **4 GB RAM** (the build alone needs about 2.5 GB), 40 GB SSD. |
| Root or sudo access | Over SSH with a key, not a password. |
| Access to the qynesis.com DNS | To add an A record for `bos` and the email records in section 3. |
| An email sending service | Any SMTP relay that can send as `@qynesis.com`: Google Workspace SMTP relay, Zoho Mail, Amazon SES, Brevo, Postmark, Mailgun. A normal Gmail account is not suitable. |
| Off-server storage for backups | Another server, a cloud bucket (Backblaze B2, Cloudflare R2, S3) or a Google Drive folder via rclone. |
| Read access to the GitHub repository | `https://github.com/Qynesis/bos` |
| A password manager | For the secrets you generate in section 5. |

Allow about two hours the first time, plus up to a day for DNS and email records to take effect.

---

## 2. Domain (DNS)

In the DNS settings for **qynesis.com**, add:

| Type | Name | Value | TTL |
| --- | --- | --- | --- |
| A | `bos` | the VPS's public IPv4 address | 300 |
| AAAA | `bos` | the VPS's IPv6 address (only if it has one and the firewall allows IPv6) | 300 |

If Cloudflare manages the DNS, set the record to **DNS only** (grey cloud) until HTTPS works, so Caddy can get its
certificate. You can switch the proxy on afterwards with SSL mode **Full (strict)**.

Check it from your own computer: `nslookup bos.qynesis.com` should return the VPS address.

---

## 3. Email records, so mail doesn't land in spam

BOS sends invitations, password resets, notifications and quotations by email, from the address you put in
`SMTP_FROM` (for example `Qynesis BOS <bos@qynesis.com>`). Mail providers trust it only when the qynesis.com DNS
says that the relay may send for the domain. Your relay's setup page gives the exact values; the shape is:

1. **SPF** (TXT on `qynesis.com`). A domain may have **only one** SPF record. If one already exists (for example for
   Google Workspace), add the relay's `include:` to it rather than creating a second record:
   `v=spf1 include:_spf.google.com include:<relay's include> ~all`
2. **DKIM** (TXT or CNAME records the relay gives you, such as `s1._domainkey`). Turn on DKIM signing in the relay
   once the records are verified.
3. **DMARC** (TXT on `_dmarc.qynesis.com`). Start by only collecting reports:
   `v=DMARC1; p=none; rua=mailto:postmaster@qynesis.com`
   After a few weeks with no failures in the reports, tighten it to `p=quarantine`.
4. Create the mailbox or alias `bos@qynesis.com` (or whatever `SMTP_FROM` uses) so replies and bounces arrive
   somewhere a person reads.

Once BOS is running, **Settings → System → Send me a test email** sends a message to you. Also send one to
`https://www.mail-tester.com` (it gives you a throwaway address) and aim for 9/10 or better.

---

## 4. Prepare the server

```bash
# As root (or with sudo) on a fresh Ubuntu 24.04
apt update && apt upgrade -y
apt install -y git ufw

# Firewall: SSH, HTTP and HTTPS only. The app, database and storage are never exposed directly.
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw enable

# Docker Engine with the Compose plugin (official convenience script)
curl -fsSL https://get.docker.com | sh
docker compose version        # should print v2.x

# Get the code
git clone https://github.com/Qynesis/bos.git /srv/bos
cd /srv/bos
```

Turn on automatic security updates (`apt install unattended-upgrades`) and make sure the server clock uses NTP
(`timedatectl` should say "System clock synchronized: yes"). Sign-in codes and the scheduler depend on the clock.

---

## 5. Fill in the real settings (`.env.production`)

All settings and secrets for the server go in `.env.production`, which is never committed to GitHub (neither is
`.env`). Generate every secret fresh: BOS refuses to start in production on a development value that was once
committed to the repository.

```bash
cd /srv/bos
cp deploy/docker/env.production.example .env.production
chmod 600 .env.production
# Generate one secret per line you need (run it five times):
openssl rand -base64 48 | tr -d '\n/+=' | cut -c1-48; echo
nano .env.production
```

| Setting | What to put |
| --- | --- |
| `BOS_PUBLIC_URL` | `https://bos.qynesis.com` (no trailing slash). Used in emails, share links and sign-in cookies. |
| `BOS_PORT` | `3200` unless something else on the server already uses it. |
| `BETTER_AUTH_SECRET` | A generated secret. Changing it later signs everybody out. |
| `CRON_SECRET` | A generated secret. |
| `BOS_DB_PASSWORD` | A generated secret. **Set it once, before the first start**: the database keeps the password it was created with. |
| `BOS_S3_SECRET` | A generated secret (file storage). Same rule: set before the first start. |
| `SEED_SUPERADMIN_EMAIL`, `SEED_SUPERADMIN_NAME` | The first super admin account (the owner of BOS, who makes someone CEO). Use a real mailbox: password resets go there. |
| `SEED_SUPERADMIN_PASSWORD` | A strong temporary password (at least 10 characters). Changed after the first sign-in. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | From your relay. Port 587 with `SMTP_SECURE=false` (STARTTLS) or 465 with `true`. |
| `SMTP_FROM` | `Qynesis BOS <bos@qynesis.com>`, an address on the domain you set up in section 3. |
| `BOS_BACKUP_DIR` (optional) | Where nightly backups are written. Default `./backups` inside `/srv/bos`. |
| `BOS_BACKUP_KEEP_DAYS` (optional) | How many days of backups to keep on the server. Default 14. |
| `BOS_BACKUP_HOUR` (optional) | Hour of the nightly backup, Dhaka time. Default 3. |

Store a copy of the finished file in the password manager. Without `BOS_DB_PASSWORD` and `BOS_S3_SECRET`, backups
still restore (section 10), but the running containers can't be recreated as they are.

---

## 6. Start BOS

Always run Docker Compose through `./deploy/docker/compose.sh`, which feeds `.env.production` to Docker Compose.

```bash
cd /srv/bos
BOS_VERSION=$(git rev-parse --short HEAD) ./deploy/docker/compose.sh up -d --build
```

The first build takes 5–10 minutes. Compose then starts, in order:

1. `postgres` and `rustfs` (database and file storage),
2. `migrate`, which creates the database tables and the storage bucket and adds the starting data (roles, number
   sequences, categories, document templates, the Qynesis logo and the first super admin), then exits,
3. `app` (BOS itself, on `127.0.0.1:3200`), `cron` (runs scheduled work every 5 minutes) and `backup`.

Check it:

```bash
./deploy/docker/compose.sh ps                 # app, cron, backup, postgres, rustfs "running"/"healthy"; migrate "exited (0)"
./deploy/docker/compose.sh logs migrate       # should end without errors
./deploy/docker/compose.sh logs -f app        # Ctrl+C to stop following
curl -s http://127.0.0.1:3200/api/health      # {"ok":true,"database":"up",...}
```

If `app` keeps restarting, its log names the setting that is wrong (for example "BETTER_AUTH_SECRET is still a
development value"). Fix `.env.production` and run the `up -d --build` command again.

---

## 7. HTTPS with Caddy

Caddy gets and renews the certificate on its own.

```bash
apt install -y debian-keyring debian-archive-keyring apt-transport-https curl
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
apt update && apt install -y caddy
```

Replace `/etc/caddy/Caddyfile` with:

```
bos.qynesis.com {
    encode zstd gzip
    reverse_proxy 127.0.0.1:3200
}
```

Then `systemctl reload caddy`, and open **https://bos.qynesis.com**. You should see the sign-in page with a valid
padlock.

Already running a reverse proxy in Docker (Traefik, nginx-proxy, another Caddy container)? Put its Docker network
name in `.env.production` as `BOS_PROXY_NETWORK=<name>`, start BOS with
`./deploy/docker/compose.sh -f compose.yaml -f deploy/docker/compose.proxy.yaml up -d --build`, and point the proxy
at `http://bos:3200`. With nginx, set `client_max_body_size 210m;` and `proxy_request_buffering off;` in
the BOS `server` block: research videos can be 200 MB, and a lower limit refuses them with error 413.

---

## 8. First sign-in and first-day setup

1. Sign in with `SEED_SUPERADMIN_EMAIL` and `SEED_SUPERADMIN_PASSWORD`. This is the super admin: it can do everything
   and is the only account that can make someone CEO or limit what a CEO can do.
2. **Account and security** (your name at the bottom of the menu): change the password, then turn on **two-step sign-in** and keep the backup codes in the password
   manager. The starting data never touches this account again, so the temporary password in `.env.production`
   no longer works once you change it.
3. **Settings → System**: every card should be green (database, email, storage, scheduled work, backups). Use
   **Send me a test email**. "Scheduled work" turns green within 5 minutes of starting; "Backups" after the first
   backup (it runs at start when there is none yet).
4. **Settings → Company profile**: legal name, address, phone, email, website and logo. These print on every quotation,
   invoice and receipt.
5. **Settings → Numbering**: check the next quotation number (it continues the paper series, QYN-YYYY-1016) and set
   the next invoice and receipt numbers if they should continue an earlier series. Numbers can't repeat.
6. **Settings → Signatures** and **Settings → Document templates**: add the people who sign documents, and adjust
   the templates.
7. **People**: add staff and send invitations (each person gets an email link and sets their own password).
   **People → Departments and titles** for the company structure. To make someone CEO, open their page, then
   **Access → Give a role → CEO**. The CEO starts with every permission; to take one away, untick it on
   **Access → CEO** (for every CEO) or add a **Block** exception on that person's Access tab (for one CEO).
8. **Access**: review what each role may do (Super admin, CEO, HR, Manager, Finance, Sales, Staff, Support desk) and give people
   their company roles. Project roles (Project manager, Team lead, Developer, Designer, QA, Support, Client liaison)
   are given on each project's Team tab.
9. **Tickets → Routing rules**: who owns support tickets and other kinds by default.
10. **Finance → Categories**: check the income and expense categories.

---

## 9. Backups (and copying them off the server)

The `backup` container makes, every night at `BOS_BACKUP_HOUR` (Dhaka time):

- `backups/db/bos-YYYYMMDD-HHMM.dump`: the whole database,
- `backups/files/files-YYYYMMDD-HHMM.tar.gz`: every stored file (issued PDFs, attachments, logos, signatures),

and deletes ones older than `BOS_BACKUP_KEEP_DAYS`. **Settings → System** shows the last run.

A backup on the same disk doesn't survive the server being lost. Copy the folder off the server every night. With
rclone (configure a remote once with `rclone config`, for example a Backblaze B2 bucket called `qynesis-backups`):

```bash
apt install -y rclone
rclone config                                     # create a remote named "offsite"
# Run at 04:30, after the 03:00 backup:
( crontab -l 2>/dev/null; echo '30 4 * * * rclone copy /srv/bos/backups offsite:qynesis-backups/bos --max-age 48h >> /var/log/bos-offsite.log 2>&1' ) | crontab -
```

Make a backup right now (do this before every update):

```bash
./deploy/docker/compose.sh run --rm -e BOS_BACKUP_ONCE=1 backup
```

---

## 10. Test that a backup restores

A backup you have never restored is a guess. Do this once before people rely on BOS, then every three months, on a
**separate test server** (or a fresh VPS you delete afterwards), never on the live one:

1. Set up the test server as in sections 4–6, with its own `.env.production` (any secrets) and without DNS or Caddy.
2. Copy one `bos-*.dump` and the matching `files-*.tar.gz` into `/srv/bos/backups/db/` and `/srv/bos/backups/files/`.
3. Restore the database:
   ```bash
   ./deploy/docker/compose.sh stop app cron
   ./deploy/docker/compose.sh run --rm --entrypoint sh backup /deploy/restore.sh /backups/db/bos-YYYYMMDD-HHMM.dump
   ```
4. Restore the files:
   ```bash
   ./deploy/docker/compose.sh stop rustfs
   docker run --rm -v qynesis-bos_s3data:/data -v "$PWD/backups:/backups:ro" alpine \
     sh -c 'rm -rf /data/* && tar -xzf /backups/files/files-YYYYMMDD-HHMM.tar.gz -C /data'
   ./deploy/docker/compose.sh up -d
   ```
5. Open the test server through an SSH tunnel (`ssh -L 3200:127.0.0.1:3200 root@<test server>`, then
   http://localhost:3200), sign in as a real user and check: the latest quotations open and their PDFs download,
   **Finance → Ledger → Check integrity** reports the ledger intact, recent messages and tickets are there.
6. Write down the date and the result. Delete the test server.

The same steps, on the live server, are the recovery procedure after a disaster (new server, latest off-site
backup). Restoring replaces everything in the database, so on the live server make a fresh backup first.

---

## 11. Updating BOS

```bash
cd /srv/bos
./deploy/docker/compose.sh run --rm -e BOS_BACKUP_ONCE=1 backup     # backup first
git pull
BOS_VERSION=$(git rev-parse --short HEAD) ./deploy/docker/compose.sh up -d --build
./deploy/docker/compose.sh ps
```

Database changes apply automatically (`migrate` runs before the app starts). Expect a minute or two of downtime
while the new app starts. **Settings → System** shows the running version.

Old images pile up over time: `docker image prune -f` once a month.

---

## 12. Keeping an eye on it

- **Settings → System** (CEO, or anyone with "Manage settings"): database, email, storage, scheduled work, backups,
  stuck background tasks (with "Try again"). Look at it weekly, and whenever someone says an email didn't arrive.
- Uptime: add `https://bos.qynesis.com/api/health` to a free monitor (UptimeRobot, Better Stack) that emails you
  when it stops answering.
- Disk: `df -h` monthly. Backups and Docker images are what grows.
- Logs: `./deploy/docker/compose.sh logs --since 1h app`. Errors are single JSON lines with a `digest`; the error
  page a user sees shows the same reference, so they can quote it to you.
- **Audit trail** in BOS records who changed what and when, including leaving client mode.

---

## 13. Rules staff should know

- **Client mode** (the screens you show a customer, under "Client mode" in the menu): opening it locks that browser.
  To get back to the workspace, staff type their own password; five wrong tries sign the browser out. The lock is
  kept on the server, so clearing cookies, opening a new tab or pressing Back doesn't get around it. The customer
  can still use the client screens they were shown (fill in requirements, look at that client's quotations), so
  stay with them.
- **Finance entries and issued documents can't be edited or deleted**, by anyone. Mistakes are corrected with a
  reversal or adjustment that keeps the history. This is deliberate.
- **Formal project channels** are a permanent record: messages there can't be edited or deleted.
- The working week assumes **Friday off** (daily report reminders, streaks). Saturday counts as a workday.
- Amounts in different currencies are never converted: reports show one total per currency.

---

## 14. When something goes wrong

| Symptom | Likely cause and fix |
| --- | --- |
| `app` restarts; log says a secret is a development value | Fill that setting in `.env.production`, then `up -d --build`. |
| `migrate` exited with an error | `./deploy/docker/compose.sh logs migrate`. Usually a wrong `BOS_DB_PASSWORD` after the database was already created with another one. |
| Browser shows 502 Bad Gateway | The app isn't running or healthy: `compose.sh ps`, then its log. |
| No padlock / certificate error | DNS doesn't point at the server yet, port 80 or 443 is closed, or Cloudflare proxy is on (section 2). `journalctl -u caddy`. |
| Emails don't arrive | Settings → System → email card and "Send me a test email". Then check SPF/DKIM (section 3) and the relay's own log. Emails are retried automatically for several hours; stuck ones appear in Settings → System. |
| Emails arrive in spam | SPF, DKIM or DMARC missing or wrong; check with mail-tester.com. |
| "Scheduled work" warning in Settings → System | The `cron` container stopped: `compose.sh up -d cron`, then `compose.sh logs cron`. |
| Someone is locked out of client mode | They sign in again with their password (five wrong tries sign the browser out on purpose). |
| Someone forgot their password | "Forgot password" on the sign-in page sends a reset link (valid one hour). |
| Lost the second sign-in step (phone) | They use one of their backup codes, then set up two-step sign-in again under Account and security. Without a backup code there is no button for it yet ([backlog](FEATURE-BACKLOG.md)); on the server, after confirming who is asking: `./deploy/docker/compose.sh exec postgres psql -U bos -d bos -c "DELETE FROM two_factors WHERE user_id = (SELECT id FROM users WHERE email = 'person@qynesis.com'); UPDATE users SET two_factor_enabled = false WHERE email = 'person@qynesis.com';"` They sign in with their password and turn it on again. |
