# ChocoTrack

A Shopify embedded admin app for inventory. Shopify holds all records; the app stores only OAuth sessions.

- **Inventory** (the main purpose): watch selected products against a minimum and maximum per location, flag what is low, and suggest transfers between locations as draft transfers in Shopify. Plan and status: [`inventory_tracker.md`](docs/inventory_tracker.md). The setup guide ([`inventory_onboarding_plan.md`](docs/inventory_onboarding_plan.md)) must be finished before alerts show. **Predictive Inventory** adds items expected to fall below their minimum by the weekly restock day (Friday by default), from recent sales, where it is switched on ([`predictive_inventory.md`](docs/predictive_inventory.md); needs the `read_orders` scope, approved in production 2026-12-07). Next up: a per-location **Predict Sales** estimate in each Inventory cell ([`predict_sales_button.md`](docs/predict_sales_button.md)); planned after that: history graphs (see "Future development" in the tracker doc). Barcode sheet printing was scrapped (2026-12-24).
- **Removed (2026-12-23):** the Assemble and Disassemble pages and the Sampler Kits settings (the former Sampler Builder). Their history, the hosting plan and the security review are still in [`deprecated/sampler_builder.md`](docs/deprecated/sampler_builder.md).

| Folder | What |
|---|---|
| `choco-track/` | The Shopify app (React Router, TypeScript, Polaris web components, Prisma for sessions) |
| `choco-track/app/docs/`, `choco-track/app/routes/docs.*.tsx` | The public end-user documentation at `/docs` (setup, pack sizes, creating transfers, Predictive Inventory), linked from the home page. Screenshots are in `choco-track/public/docs/images/`. It needs no sign-in, so keep anything private out of it |
| `deploy/droplet/` | The production stack (Docker Compose, Caddy, scripts) and its runbook |
| `dropaudit.sh` | Read-only security audit of the Droplet |

## Run the app (development)

Prerequisites: Node 22.12+, [Shopify CLI](https://shopify.dev/docs/api/shopify-cli) 5+, a Partner/Dev Dashboard account and a development store.

```bash
./start.sh             # from the repo root: starts the DEV app safely (see below)

# or by hand:
cd choco-track
npm install
shopify app dev --config shopify.app.toml   # always name the dev config: the CLI can otherwise attach to the production app (see choco-track/e2e/README.md)
```

`start.sh` always names the dev config (`shopify.app.toml`), refuses to run if that config is not the dev app, and removes the dev preview when you press Ctrl+C. `./start.sh check` only verifies the setup; `./start.sh clean` removes a leftover preview. While it runs, open **ChocoTrack** (not *ChocoTrack Production*) in the dev store's admin; when it is stopped the dev app shows `https://example.com`, which is normal. Production only gets tested, reviewed code.

Screens: **Inventory** (`/app/inventory`, the home page: read-only, with search and location choices; the header row, Product and a Total column stay in view while scrolling; **Predict Sales** shows the average units sold a week under each Total and beside each location's count)) and **Settings** (`/app/settings`: one Inventory section with Tracked products (add products, targets, the Untracked switch), transfer sources, pack sizes, Predictive Inventory and the setup/reset card). Products are flagged for the Inventory report with the `choco_track.tracked` product metafield and given targets in the `choco_track.targets` variant metafield (both are set from the app). Older stores may still carry the `choco-track-kit` tag and the `choco_track.kit_size` and `choco_track.category` variant metafields from the removed kit feature; the app ignores them and never creates them. Mini bar flavors are variants of their category product (`Mini Bars - Rare`); a variant's `choco_track.display_name` metafield is the name shown in the app.

## Rebuild a development store from the River Sea export

`scripts/import-river-sea.mjs` replaces every product in a **development store** with a Shopify product export, applies the SKUs from `Mini SKUs.csv`, sets starting stock from an inventory export (minis 1500 at the Factory; 60g bars and other tracked variants without real counts get made-up stock), and creates the `Mini bars` and per-category collections. It refuses to run against a store that is not a partner development store, validates everything before writing, and only deletes with `--apply`.

```bash
shopify store auth --store <store>.myshopify.com --scopes read_products,write_products,read_inventory,write_inventory,read_locations,read_publications,write_publications
npx esbuild scripts/import-river-sea.mjs --bundle --platform=node --format=esm --outfile=/tmp/import-river-sea.mjs
node /tmp/import-river-sea.mjs <store>.myshopify.com products_export_1.csv "Mini SKUs.csv" inventory_export_1.csv            # dry run
node /tmp/import-river-sea.mjs <store>.myshopify.com products_export_1.csv "Mini SKUs.csv" inventory_export_1.csv --probe    # create and remove one throwaway product
node /tmp/import-river-sea.mjs <store>.myshopify.com products_export_1.csv "Mini SKUs.csv" inventory_export_1.csv --apply --confirm=<store>.myshopify.com   # asks you to repeat the domain before deleting every product
node /tmp/import-river-sea.mjs <store>.myshopify.com products_export_1.csv "Mini SKUs.csv" inventory_export_1.csv --finish  # only collections, flavor names, published flags
```

It expects locations named Warehouse, Factory, Market Store and Cafe (the live store's Myterra Warehouse, Reston, Union Market and Chantilly). Save a snapshot of the store before `--apply`. The export's `Published` column is applied to the Online Store channel (needs the `read_publications`/`write_publications` scopes above; without them that step is skipped with a warning).

## Checks

```bash
scripts/check.sh                                     # everything below in one go (what the pre-push hook and deploy run)
npm run typecheck && npm run lint && npm run build   # in choco-track/
npm run test:coverage                                # unit and render tests, 80% gate (1,100 tests, 99% lines)
LIVE_STORE=<store>.myshopify.com npm run test:live  # real queries and the Inventory writes (each test restores what it changes)
```

Turn on the pre-push hook once per clone: `git config core.hooksPath .githooks` (`./start.sh check` says whether it is on). The shell scripts have their own tests: `scripts/tests/shell-scripts.test.sh`.

The unit tests use a fake GraphQL client. The live test needs the `shopify store auth` step above.

## Deploy

Production runs at `https://chocotrack.franson.nyc` on a small DigitalOcean Droplet (Docker Compose, Caddy with a Let's Encrypt certificate, SQLite sessions). Setup, secrets, deploys, rollback and backups are in [`deploy/droplet/README.md`](deploy/droplet/README.md). There is no CI service. After a pull request is merged into `main`, run `deploy/local-deploy.sh` on your Mac: it checks that `main` is clean and equals `origin/main`, runs the checks, builds and pushes the image, asks `y/N`, and deploys it by digest over SSH as the `deploy` user with a dedicated, restricted key (`deploy/setup-deploy-key.sh` creates and installs it). If the app outgrows the Droplet, see "Moving on" in that file.

Security posture, in short: key-only SSH with no root login, read-only containers with no capabilities, images pinned by digest, a deploy key that can only deploy an image, private and backed-up session data, unsigned webhooks rejected at the edge, and a minimal public home page (`/` shows only a Documentation link; Shopify's `?shop=` visits are forwarded into the app). The latest findings and what is deliberately deferred are in "Security review" in [`deprecated/sampler_builder.md`](docs/deprecated/sampler_builder.md).
