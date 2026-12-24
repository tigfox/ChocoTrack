# Plan: move off GitHub Actions, build locally, and rebuild the server

Status: **plan only, nothing implemented.** Written 2026-12-18.

Two changes, done in this order so the new server is never set up around a CI path we are about to delete:

- **Part A** replaces `.github/workflows/ci.yml` with local scripts (checks, image build, deploy).
- **Part B** stands up a new Droplet with the new flow and cuts production over to it.

## Decisions already made

| Topic | Decision |
|---|---|
| Image build | On the Mac, `docker buildx --platform linux/amd64` (confirm arch in B1) |
| Registry | Keep `ghcr.io/tigfox/chocotrack`, pushed from the Mac, public package, pulled by digest |
| Gates | One local check script, a git `pre-push` hook, and a clean-`main` rule in the deploy script. The `main` ruleset (1 approving review, code-owner review) stays as the human gate. It has no required status check, so nothing in GitHub blocks removing CI. |
| Production approval | The `production` environment approval is replaced by a `y/N` prompt in the deploy script |
| SSH | Drop the restricted CI key and `ci-entry.sh`; deploy over the admin account's SSH |
| Who deploys | The user, after merging. I open the PR and stop; the user merges and deploys; then I run the browser tests (`APP_HANDLE=chocotrack-production npm run test:e2e`) |
| Dependabot, CODEOWNERS | Keep (they run on GitHub, not Actions) |
| Hostname | Keep `https://chocotrack.franson.nyc` (DNS cutover; Shopify config unchanged) |
| Sessions | Copy `sessions.sqlite` to the new server so nobody is signed out |
| Old server | Keep a few days as a rollback path, then the user destroys it |
| New Droplet | Ubuntu 24.04 LTS, 1 vCPU / 1-2 GB, same layout as the README's "Sizing" |

## Part A: local build and deploy (code changes, one PR)

Branch off `main`; one PR for the user to review. Unit tests and the docs change land with it.

1. **`scripts/check.sh`** (repo root): in `choco-track/`, `npm ci` (only if the lockfile is newer than `node_modules`), `npm run typecheck`, `npm run lint`, `npm run test:coverage` (80% gate), `npm run build`. This is the old `app` job. Fails fast, nonzero exit.
2. **`.githooks/pre-push`**: runs `scripts/check.sh`. Enabled with `git config core.hooksPath .githooks` (documented in the README, and `./start.sh check` reports whether it is on). With CI gone, this is the only automated check on a PR branch; `--no-verify` bypasses it, which is the accepted trade-off.
3. **`deploy/local-deploy.sh`** (run from the Mac):
   - Refuses unless on `main`, tree clean, and `HEAD == origin/main` after a `git fetch`.
   - Requires `DROPLET_HOST` and `DROPLET_ADMIN_USER` in the environment (no defaults, nothing hardcoded), and a prior `docker login ghcr.io` (token with `write:packages` only, in the macOS keychain via Docker's credential helper, never in the repo).
   - Runs `scripts/check.sh`.
   - `docker buildx build --platform linux/amd64 --push -t ghcr.io/tigfox/chocotrack:<sha> choco-track`, then reads the pushed digest (`--metadata-file`) and checks it matches `sha256:<64 hex>`.
   - Prints sha, digest and host; asks `y/N`.
   - `ssh <admin>@<host> "sudo -u deploy /usr/local/lib/chocotrack/deploy.sh <sha> <digest>"` (the admin account is not in the `docker` group).
   - `--dry-run` stops before the push; `--no-push-check` is not offered.
4. **Remove the CI path:** delete `.github/workflows/ci.yml`; delete `deploy/droplet/ci-entry.sh` and its install line in `push-stack.sh`; in `bootstrap.sh` stop installing/describing the CI key, but keep the `deploy` user (it owns `/opt/chocotrack` and runs `deploy.sh`) and keep `deploy.sh` as is. Tighten the `sshd` `AllowUsers` line to the admin user plus whatever `sudo -u deploy` needs (the deploy user no longer logs in over SSH).
5. **Docs:** `README.md` (Checks, Deploy), `deploy/droplet/README.md` (replace steps 3 and 5 and the "Day to day" Deploy row, security notes about the CI key and GitHub secrets), `choco-track/AGENTS.md` / `CLAUDE.md` / `e2e/README.md` where they mention CI, `inventory_tracker.md` / `sampler_builder.md` only where they describe the deploy path. Update the release-workflow memory to say the user runs `deploy/local-deploy.sh` after merging.
6. **Tests for the scripts:** shellcheck both scripts, and a dry-run of `local-deploy.sh` that exercises the guard rails (dirty tree, wrong branch, behind origin) without pushing or touching the host.

Open item for the user, not me: the 80% coverage gate and Docker must work on the Mac. A cold emulated amd64 build with `npm ci` can take 5-15 minutes; the first build is the timing test.

## Part B: new server and cutover

Principle: build and verify the new Droplet while the old one keeps serving production. Production gets only tested, reviewed code (the same image the old server runs, or a later merged one).

### B0. Before touching anything
1. Lower the TTL on the `chocotrack.franson.nyc` A record (60-300 s), at least one old-TTL period ahead of cutover.
2. Take a fresh backup on the old server (`sudo /usr/local/lib/chocotrack/backup.sh`) and note the running `IMAGE_REF` / `DEPLOYED_SHA` from `/opt/chocotrack/.env`, plus the last lines of `releases.log`.
3. Record the old server's non-repo state: the contents of `/opt/chocotrack/.env` stay on the server (the secret is never pasted into chat); only list which keys are set, to be sure none are forgotten (`APP_DOMAIN`, `SHOPIFY_APP_URL`, `SHOPIFY_API_KEY`, `SHOPIFY_API_SECRET`, `SCOPES`, anything else `.env.example` lists), and the root crontab (backup job).

### B1. Create and bootstrap the new Droplet (user creates it; I give the commands)
1. User creates an Ubuntu 24.04 LTS Droplet and adds the admin SSH key. Confirm `uname -m` (expect `x86_64`; if `aarch64`, drop `--platform` from `local-deploy.sh`).
2. Run `bootstrap.sh` exactly as in the README (step 2), from the Part A version. Keep the root session open until `ssh <admin>@<ip> sudo -n true` works from a second terminal. Root and password logins are then off.
3. Run `deploy/droplet/push-stack.sh <admin>@<new-ip>` to install the compose file, Caddyfile, `.env.example` and the root-owned scripts.
4. Run `sudo bash dropaudit.sh` equivalent (`ssh <admin>@<new-ip> 'bash -s' < dropaudit.sh`) and read the result.
5. Install the backup cron (`15 3 * * * /usr/local/lib/chocotrack/backup.sh`) in root's crontab.

### B2. Configure and test without touching production DNS
1. On the new Droplet, as `deploy`: `cp .env.example .env && chmod 600 .env`, fill in the same values as the old server (same production Shopify app: same `SHOPIFY_API_KEY` / `SHOPIFY_API_SECRET`, same `SCOPES`, `APP_DOMAIN=chocotrack.franson.nyc`). The user types the secret on the server; it never goes into chat, the repo or a shell history.
2. Deploy the image with `deploy/local-deploy.sh` using `DROPLET_HOST=<new-ip>` (the same sha the old server runs, from a clean, merged `main`). This also proves the local pipeline end to end on a server that carries no risk.
3. Check the container directly: `ssh` in and `curl -s http://127.0.0.1:3000/healthz` via `docker compose exec`/a temporary check inside the compose network (the app has no published port, by design) and `sudo docker compose ps` shows `healthy`.
4. Caddy cannot get a certificate for `chocotrack.franson.nyc` until DNS points at the new IP, so full HTTPS is verified at cutover (B4). To catch Caddy or firewall problems earlier, the user may temporarily start with `APP_DOMAIN=<new-ip-with-dashes>.sslip.io` and check `https://.../healthz` returns `ok` (health only: never install or open the production Shopify app against an sslip.io name), then set `APP_DOMAIN` back and `docker compose up -d`.

### B3. Move the sessions (live Shopify tokens)
1. Plan for a short window: the old app is stopped, the file is copied, the new app starts. Expect a minute or two of downtime; Shopify retries webhooks that fail meanwhile.
2. On the old server: `sudo docker compose stop app` (so SQLite is quiescent), then copy `/opt/chocotrack/data/sessions.sqlite` straight to the new server over SSH from the laptop (`ssh old 'sudo cat ...' | ssh new 'sudo tee ...'`, or `scp` through the laptop with the temp copy created `umask 077` in a throwaway directory outside the repo). Nothing is stored in the repo or left on the laptop: delete the temp copy afterwards (`rm -P`). Encrypt it with `age` if it must rest anywhere.
3. On the new server: stop the app, put the file at `/opt/chocotrack/data/sessions.sqlite`, `chown 1000:1000`, mode 600 (the data directory stays 700, owned by uid 1000, per the README), start the app, wait for `healthy`.
4. If anything goes wrong here, `docker compose start app` on the old server restores service immediately (DNS has not moved yet).

### B4. Cutover
1. Change the A record for `chocotrack.franson.nyc` to the new IP (DNS-only, no proxy, so Caddy can get its certificate).
2. Watch `sudo docker compose logs -f caddy` on the new server for the certificate; then `curl -sS https://chocotrack.franson.nyc/healthz` prints `ok`, and the certificate issuer/expiry look right.
3. `dig +short chocotrack.franson.nyc` from more than one resolver shows the new IP.
4. Open the app from the production store admin (ChocoTrack Production): it loads without re-authenticating, Inventory and Settings render.
5. I run the browser tests against production (`APP_HANDLE=chocotrack-production npm run test:e2e` from `choco-track/`) once the user confirms the page is up. If the user interrupts or rejects the run, wait for their next message.
6. Confirm Shopify can reach the webhook URLs (trigger an event, or check the app's webhook delivery page in the Dev Dashboard) and that the privacy webhooks are still answered.

### B5. Rollback path (until the old server is destroyed)
- Point the A record back at the old IP and `sudo docker compose start app` on the old server. Any sessions created on the new server in the meantime are lost; users sign in again. The old server's images and `releases.log` are untouched.

### B6. Retire the old server (user, after a few days of clean running)
1. Take a last backup from the old server and keep it, encrypted, only if wanted (it holds tokens).
2. Remove the CI deploy key line from the old server's `authorized_keys` and destroy the Droplet in the DigitalOcean console. Check that no DigitalOcean snapshot, reserved IP or firewall for it is still being billed.
3. Delete, in GitHub (user): the `production` environment and its four secrets (`DROPLET_HOST`, `DROPLET_USER`, `DROPLET_SSH_KEY`, `DROPLET_KNOWN_HOSTS`). Delete the private key file if any copy still exists locally.
4. Restore a normal TTL on the DNS record.
5. Update the docs that name the server (README "Deploy" and `deploy/droplet/README.md` smoke-test/sizing notes) with the new Droplet's date, size and OS, and update the "Session handoff" in `sampler_builder.md` if it records the old host.

## Order of work

1. Part A PR, reviewed and merged by the user.
2. B0-B2 (new server up, same image, behind no DNS).
3. B3-B4 in one sitting, at a quiet hour for the store team (a few minutes of downtime).
4. B5 stays available; B6 a few days later.

## Risks and checks

- **Cold amd64 builds are slow** on Apple Silicon. First run measures it; if intolerable, a remote `buildx` builder on the new Droplet (a build-only context over SSH) or a temporary larger Droplet is the fallback, to be decided then.
- **Local checks are only as reliable as the Mac** (Node 22.12+, Docker running). `check.sh` prints the Node version it used.
- **The sessions file carries live access tokens.** It moves only over SSH, is never in the repo or in chat, and the temp copy is wiped.
- **The pre-push hook can be skipped** (`--no-verify`); the ruleset's required review and the clean-`main` rule in `local-deploy.sh` still apply.
- **Let's Encrypt rate limits:** a failed first certificate attempt retries on its own; avoid repeatedly recreating the Caddy data volume on the new server.
- **Admin key on the Mac now reaches production.** Keep the SSH key passphrase-protected (the README already suggests the keychain) and the ghcr token scoped to `write:packages`.

## Out of scope

- Changing the Shopify app config, scopes or webhooks (hostname unchanged).
- Moving to PostgreSQL or a managed platform ("Moving on" in the Droplet README).
- The frozen `mockup/`.
