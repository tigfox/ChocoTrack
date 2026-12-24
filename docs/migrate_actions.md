# Plan: move off GitHub Actions, build locally, and rebuild the server

Status: **done 2026-12-24.** Parts A and B are complete and in production (PRs #47 and #50). The server was not rebuilt. Written 2026-12-18.

Scope: move off GitHub Actions only; the Droplet is kept.

- **Part A** replaces `.github/workflows/ci.yml` with local scripts (checks, image build, deploy).
- **Part B** is cleanup of the old CI path on the existing server and in GitHub.

## Decisions already made

| Topic | Decision |
|---|---|
| Image build | On the Mac, `docker buildx --platform linux/amd64` (confirm with `uname -m` on the Droplet; if `aarch64`, drop `--platform` from `local-deploy.sh`) |
| Registry | Keep `ghcr.io/tigfox/chocotrack`, pushed from the Mac, public package, pulled by digest |
| Gates | One local check script, a git `pre-push` hook, and a clean-`main` rule in the deploy script. The `main` ruleset (1 approving review, code-owner review) stays as the human gate. It has no required status check, so nothing in GitHub blocks removing CI. |
| Production approval | The `production` environment approval is replaced by a `y/N` prompt in the deploy script |
| SSH | Drop the restricted CI key and `ci-entry.sh`; deploy over the admin account's SSH |
| Who deploys | The user, after merging. I open the PR and stop; the user merges and deploys; then I run the browser tests (`APP_HANDLE=chocotrack-production npm run test:e2e`) |
| Dependabot, CODEOWNERS | Keep (they run on GitHub, not Actions) |
| Server | Keep the existing Droplet, hostname and sessions. No rebuild |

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

## Part B: clean up the existing server (no new server)

Scope change (2026-12-23): the server is **not** being rebuilt. Production stays on the current Droplet, with the same hostname, `.env` and sessions. Only the deploy path changes. After Part A is merged and the first local deploy has succeeded:

1. **First local deploy.** From the Mac: `deploy/local-deploy.sh --dry-run`, then the real run. It reuses the current `deploy.sh` and `/usr/local/lib/chocotrack` on the host, so nothing on the server needs to change first. Confirm `curl https://chocotrack.franson.nyc/healthz` prints `ok`; I then run the browser tests (`APP_HANDLE=chocotrack-production npm run test:e2e`).
2. **Retire the CI key on the Droplet (user; prepared, NOT yet run).** `deploy/droplet/retire-ci.sh` does it and changes nothing without `--apply`. It removes the `ci-entry.sh` line from `/home/deploy/.ssh/authorized_keys`, deletes `/usr/local/lib/chocotrack/ci-entry.sh`, and removes `deploy` from `AllowUsers` (tested with `sshd -t` first, restored if that fails, then `systemctl reload ssh`). Each edited file is first copied to `<file>.pre-retire-ci`. Its tests run against a fake filesystem, never the server. Do it only after the first local deploy succeeded:
   ```bash
   scp deploy/droplet/retire-ci.sh <admin>@<droplet>:/tmp/      # read it first
   ssh <admin>@<droplet> 'sudo bash /tmp/retire-ci.sh'          # dry run: prints WOULD lines only
   ssh <admin>@<droplet> 'sudo bash /tmp/retire-ci.sh --apply'
   ssh <admin>@<droplet> 'sudo -u deploy true && echo admin ok' # a second, fresh admin login must still work
   ```
   Rollback: copy each `*.pre-retire-ci` file back (and `sshd -t && sudo systemctl reload ssh`). The old `ci-entry.sh` can be restored from git history, but with the GitHub secrets gone nothing would call it.
3. **GitHub side: done 2026-12-23.** The `production` environment and its four secrets (`DROPLET_HOST`, `DROPLET_USER`, `DROPLET_SSH_KEY`, `DROPLET_KNOWN_HOSTS`) were deleted after the local `amd64` build succeeded. The old CI deploy path no longer exists, so deploy only with `deploy/local-deploy.sh`. The user should also delete any local copy of the old CI private key (`chocotrack-deploy`).
4. **Check the `main` ruleset** has no required status check pointing at the deleted workflow (it had none).

## Order of work

1. Part A PR, reviewed and merged by the user.
2. Part B steps 1 to 4.

## Risks and checks

- **Cold amd64 builds are slow** on Apple Silicon. First run measures it; if intolerable, a remote `buildx` builder on the Droplet (a build-only context over SSH) or a temporary larger Droplet is the fallback, to be decided then.
- **Local checks are only as reliable as the Mac** (Node 22.12+, Docker running). `check.sh` prints the Node version it used.
- **The pre-push hook can be skipped** (`--no-verify`); the ruleset's required review and the clean-`main` rule in `local-deploy.sh` still apply.
- **Admin key on the Mac now reaches production.** Keep the SSH key passphrase-protected (the README already suggests the keychain) and the ghcr token scoped to `write:packages`.

## Out of scope

- Changing the Shopify app config, scopes or webhooks (hostname unchanged).
- Moving to PostgreSQL or a managed platform ("Moving on" in the Droplet README).
- Rebuilding or replacing the server.
- The frozen `mockup/`.

## Update (2026-12-24): deploy as the `deploy` user

The first local deploy used the admin account (`sudo -u deploy`). It now uses the `deploy` user with a dedicated key, so the admin key is not the one used for deploys:

- `deploy/setup-deploy-key.sh` creates `~/.ssh/chocotrack_deploy` (ed25519; passphrase asked in a terminal) and installs the public half through `deploy/droplet/install-deploy-key.sh`, which adds `restrict,command="/usr/local/lib/chocotrack/deploy-entry.sh"` to the deploy user's `authorized_keys` and adds `deploy` to `AllowUsers` (`sshd -t` before reload, backups as `*.pre-deploy-key`). Dry run by default; `--apply` changes things.
- `deploy-entry.sh` is the forced command (the old `ci-entry.sh` under a new name): it accepts only `deploy <40-hex sha> <sha256 digest>`. `push-stack.sh` installs it.
- `local-deploy.sh` needs only `DROPLET_HOST` (and optionally `DROPLET_DEPLOY_KEY`), checks the key file is mode 600/400, and runs `ssh -i <key> deploy@<host> "deploy <sha> <digest>"`.
- `retire-ci.sh` is removed: it had been run once, and re-running it would undo this.

### Final state (2026-12-24)

- No GitHub Actions workflow; the `production` environment and its secrets are deleted; the `main` ruleset (review, CODEOWNERS) is unchanged. Dependabot still opens PRs (npm, docker, docker-compose).
- Production is deployed with `deploy/local-deploy.sh` from the Mac as the `deploy` user with the restricted key `~/.ssh/chocotrack_deploy` (forced command `deploy-entry.sh`). First local deploy: `0a02440`, 2026-12-24 01:01 UTC, healthy. The key was installed after #50; checked: arbitrary commands, a shell, scp and forwarding are all refused, and a valid-form deploy of a bogus digest fails at the pull and changes nothing.
- On the Droplet: the old CI key, `ci-entry.sh` and the old `AllowUsers` entry are gone (backups `*.pre-retire-ci`); `AllowUsers` is now `tigfox deploy` (backup `00-hardening.conf.pre-deploy-key`).
- Not done / open: shellcheck has not been run on the scripts; the real end-to-end deploy through the deploy key (not just the failing-pull test) happens at the next release; the key has no passphrase until `ssh-keygen -p -f ~/.ssh/chocotrack_deploy`; the pre-push hook is off until `git config core.hooksPath .githooks`.
