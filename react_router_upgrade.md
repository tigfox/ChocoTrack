# React Router security upgrade (plan)

Status: **planned 2026-12-10, not started.** Branch when started: `chore/react-router-upgrade`, from `main`.

## Why

GitHub Dependabot lists open alerts on `choco-track`; eight are for `react-router`, a runtime dependency pinned at **7.18.2**:

| Alert | Severity | Issue | Fixed in |
|---|---|---|---|
| #18, #19 | high | Polynomial-time ReDoS in `matchPath` / `matchRoutes` trailing-slash handling | 7.18.3 |
| #16, #17 | medium | Open redirect via a tab character in `redirect()` paths | 7.18.3 |
| #13, #14 | medium | Cross-scheme CSRF bypass in origin validation | 7.18.3 |
| #11, #12 | medium | XSS from `escapeHtml` use in meta-refresh HTML attributes | 7.18.4 |

Dependabot already has PRs for the family (#13 `@react-router/serve`, #15 `@react-router/dev`, 7.18.2 to 7.18.6). Every request passes Shopify authentication first, which lowers the exposure, but a ReDoS and a CSRF check are worth closing.

## Why it is not a plain merge

`choco-track/CHANGELOG.md` records that the family is **pinned to 7.18.2 on purpose**. From 7.18.3 the CSRF check compares the request URL's host, so behind a reverse proxy that talks to the app over plain HTTP, **every action returns `400 Bad Request`**. Production is exactly that setup (Caddy, then `app:3000`), and so is `shopify app dev` through a tunnel. The React Router 7.18.3 changelog says the same, and names the fix: add the internal host to **`allowedActionOrigins`** in `react-router.config.ts`, or enable `trust proxy` (not available to `@react-router/serve`, which we use). It tells apps to test their mutation requests when upgrading.

## Plan

| Phase | Work | Done when |
|---|---|---|
| R0 | Read the 7.18.3 to 7.18.6 changelog entries and the `allowedActionOrigins` docs; reproduce the 400 on the dev app with 7.18.6 and no config; decide the config (the app's public origin, the dev tunnel pattern for `*.trycloudflare.com`, nothing broader) | Decision written here |
| R1 | Bump `react-router`, `@react-router/dev`, `@react-router/fs-routes`, `@react-router/node`, `@react-router/serve` together (one version, no caret, as now) to the latest 7.18.x; add `allowedActionOrigins` to `react-router.config.ts`; keep it as narrow as the dev tunnel and production allow | Typecheck, lint, build and the 80% test gate pass |
| R2 | A test that pins the config (production origin allowed, a foreign origin not) so a later edit cannot silently widen it | Test written first, then passes |
| R3 | **Dev app browser run** (`./start.sh`): every action path, not just pages: save targets, Add products, Refresh, Predict Sales, Suggest transfers and create drafts, Settings saves, Assemble/Disassemble, plus the full existing e2e suite | All pass; no 400s |
| R4 | Update the CHANGELOG note that explains the old pin; docs; code and security review | PR opened |
| R5 | You review and merge; CI deploys to production after the `production` approval; I then press through the same actions on **ChocoTrack Production** and watch the logs for 400s. Rollback: previous image digest (runbook) | Production actions work |

Process rules: tests first where there is code, no untested code to production, dev app before production. The dev app tunnel host changes every run, so use a pattern for `*.trycloudflare.com` there, not a fixed host, and never in the production config.

## The other runtime alerts (separate, smaller)

- `effect` (ReDoS, fixed in 3.22.1), `deepmerge-ts` (stack exhaustion, fixed in 8.0.0) and `minimatch` (DoS, fixed in 11.0.1) are transitive, mostly through the Shopify packages. Check what pulls each in; use an npm `overrides` entry only where the newer version is compatible, otherwise note it as accepted until the Shopify package updates.
- The dev-only alerts (`@graphql-tools/utils`, `lodash`, some `minimatch`) are build-time tools; fix by updating the tools where it is cheap.

## Risks

- A missed action path that still returns 400 in production. Mitigation: R3 covers every mutation, and R5 repeats it on production right after deploy.
- Setting `allowedActionOrigins` too wide weakens the CSRF check this upgrade exists to restore.
- `react-router` and its companion packages must stay on the same version; Dependabot proposes them one by one, so merge them as one PR.
