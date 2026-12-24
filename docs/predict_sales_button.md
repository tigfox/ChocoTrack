# Predict Sales button (plan)

Status: **built 2026-12-10 (W1-W5); dev-app browser run done 2026-12-10 (W6, see below); waiting for review.** Branch: `feat/predict-sales-button`, cut from `main` after the Total column (PR #37) merged. **Follow-up planned (2026-12-24): a per-location figure in each cell, see [`predict_sales_per_location.md`](predict_sales_per_location.md).**

## Goal

On the Inventory page, before anyone creates a transfer, let the store team press **Predict Sales** to see roughly how many units of each product sell **per week** across all locations, shown under the Total count on the left of the table. It answers "how fast does this move?" without opening Suggest transfers.

## Decisions (agreed 2026-12-10)

| Question | Decision |
|---|---|
| Scope | **All locations**, like Total. Ignores the per-location Predictive switch and the hidden-column checkboxes. |
| Period and average | The existing **Lookback weeks** setting (default 4). Units sold / weeks; a variant younger than the lookback is averaged over its exact age (`historyWeeks`). Under **Minimum history** (default 2 weeks) shows "-" (no estimate). |
| Display | A small subdued second line in the Total cell, e.g. `≈12/wk`. Whole numbers, `<1/wk` for tiny non-zero values, `0/wk` when it sold nothing, `-` when there is too little history. Total column widens (56px to about 72px) and the pinned offsets move with it. |
| Data path | **Separate read**, its own server intent, result kept in page state until **Refresh**. Failure shows a warning banner and leaves the table as it was. Not shared with Suggest transfers (that path is untouched). |
| Buttons | Top row: `Suggest transfers` (primary), `Refresh`, and new `Predict Sales` (secondary action). |

## What already exists (reuse, do not rebuild)

- `shopify/salesHistory.ts` `loadSales(client, { now, weeks })` returns `variantId -> locationId -> units` over the lookback, fulfilled orders credited to the shipping location, minus restocked returns, newest first; reads the whole window (the 1,000-order cap was removed 2026-12-10; a read that stops early is flagged `truncated`). Needs `read_orders` (dev app has it; production does not yet).
- `domain/forecast.ts` `historyWeeks` and the exact-age rule; `domain/predictive.ts` settings (`lookbackWeeks`, `minHistoryWeeks`).
- `domain/simulation.ts` `simulatedSales` (dev app only, `SIMULATE_SALES=1`): lets the dev store show numbers though it has 0 real orders.
- `lib/requestForecasts.ts` as the pattern for a client call that never throws and returns a note on failure; `lib/handleInventory.ts` intent switch.
- `InventoryTable.tsx` Total cell and `reportRows` `total`.

## Design

**Pure domain (new `domain/weeklySales.ts`, tests first):**
`weeklySalesByVariant({ variants, sales, settings, now })` returns `Readonly<Record<variantId, number | undefined>>`: sums each variant's units across **all** locations, divides by `historyWeeks(createdAt, now, lookbackWeeks)`, and returns `undefined` when `historyWeeks < minHistoryWeeks`. Untracked variants are skipped. Plus `formatWeekly(value)` for the label (`≈12/wk`, `<1/wk`, `0/wk`, `-`). Immutable, no I/O. (Rounding: `Math.round`; a value in (0, 0.5) is `<1/wk`.)

**Server:**
- `shopify/loadWeeklySales.ts`: loads settings (lookback, min history; defaults apply when Predictive is off or never configured), tracked variants, then `loadSales` (or `simulatedSales` when simulating, with the same "Simulated sales" note), then `weeklySalesByVariant`. Returns `{ weekly, note? }`. Never throws; a failed read returns the message, a stopped or throttled read returns a note saying why and how many days it covered. Does **not** require Predictive Inventory to be switched on anywhere.
- `lib/handleInventory.ts`: new intent `loadWeeklySales`, response fields `weeklySales` and `weeklySalesNote`. Validated like the other intents. Gated like Suggest transfers is: nothing is read until the person presses the button.

**Client:**
- `lib/requestWeeklySales.ts` (mirrors `requestForecasts.ts`).
- `InventoryView.tsx`: `weeklySales` state, status `idle | loading | done`, a ticket via `createLatest()` so Refresh discards an in-flight answer (same pattern as forecasts). `Predict Sales` button `slot="secondary-actions"`, `loading` while reading, and a **"working" dialog** (modal, not dismissible while loading) saying it is reading recent orders; closes itself on success or failure. Refresh clears `weeklySales` and the note. A banner (`tone="warning"`) shows the note or the failure message; Simulated sales uses `tone="info"`.
- `InventoryTable.tsx`: Total cell gets an optional second line from `weeklySales[variant.id]`; header tooltip updated ("Available units in all locations ... Under it: average units sold a week over the last N weeks, after Predict Sales"). The column width constant and `--inv-total-w` change in one place, and the existing pinned-offset tests are updated to match.
- Shown only when alerts/setup show the table (same gating as the table). The button is hidden while the setup guide is incomplete, like Suggest transfers, since it needs the table and a setup that is finished.
- Group header rows (products with several variants) show no estimate; only variant rows do. (Possible follow-up: a sum on the group row.)

**Not changed:** Suggest transfers, forecasts, the low badge, setup, settings, scopes, `shopify.app.toml`.

## Phases (tests first, 80% gate stays, immutable data, files under 400 lines)

| Phase | Work | Done when |
|---|---|---|
| W1 | `weeklySales.ts` + `weeklySales.test.ts`: sum across locations, exact-age division, under minimum history, untracked skipped, zero sales, format thresholds | RED then GREEN, 100% of the file |
| W2 | `loadWeeklySales.ts` + fake-client tests: success, failed read, truncated note, simulated sales, Predictive off still works, no tracked variants; `handleInventory` intent + tests, `requestWeeklySales` + tests | Existing handler tests unchanged and green |
| W3 | `InventoryTable` second line and width change; update the pinned-offset assertions; render tests for each label case | Existing `InventoryView`/table tests green |
| W4 | `InventoryView`: button, working dialog, banner, Refresh clears, stale-answer discard; render tests (button order, loading dialog, result shown, failure banner, Refresh) | |
| W5 | Docs (`inventory_tracker.md` Change 8, README screens line, this file's status), `npm run typecheck && lint && build && test:coverage`, **code-reviewer** pass, security-reviewer pass (new intent, orders data) | PR opened |
| W6 | Dev-app browser tests (below) after you merge; you review/merge/deploy, I run them | Checklist passes |

## Browser tests (dev app, `./start.sh`, `--config shopify.app.toml`)

1. Button order in the top row: Suggest transfers, Refresh, Predict Sales.
2. Press Predict Sales: the working dialog appears, then closes; the Total cells gain `≈N/wk` lines; the table scroll position and the pinned Product/Total offsets are unchanged and the line does not clip at the new width.
3. With **Simulate sales** on, values follow the card's rates and the info banner says they are simulated.
4. Variant younger than minimum history shows `-`; a variant with no sales shows `0/wk`.
5. Refresh clears the estimates; pressing Predict Sales again repopulates.
6. Hide a location checkbox: the estimate does not change (all locations), same as Total.
7. Failure path: remove the `read_orders` approval (or use a store without it): warning banner, table unchanged, no crash.
8. Existing "Inventory table: pinned header, Product and Total" browser tests still pass (width updated).

## Deployment

1. Dev app only for build and test: no scope or `shopify.app.toml` change is needed (`read_orders` is already on the dev app). I open the PR; **you review and merge; CI deploys to production after you approve the `production` environment** (see `deploy/droplet/README.md`). Per "production gets no untested code", I run the browser checks above on the dev app **before** you approve that deploy.
2. **Production scope:** `read_orders` is already in `shopify.app.chocotrack-production.toml` (Predictive Inventory is live), so no scope change or merchant re-approval is needed for this feature.
3. After deploy: open the production app, press Predict Sales once, confirm numbers (), no other page changes. Rollback is the previous image digest per the runbook; nothing is stored, so there is no data to undo.

## Risks and accepted limits

- **Same limits as Predictive Inventory:** sales are windowed by order creation date but counted when fulfilled; the whole window is read, with a 90 second / 20,000 order safety stop and retries when Shopify throttles (note shown); a fulfillment or refund with over 50 lines is cut at 50 silently; orders reach back about 60 days, so lookback stays capped at 8 weeks.
- **Cost:** one orders read per press. Mitigated by "only when asked", keeping it until Refresh, and a disabled button while loading (no double presses).
- **Total column width** grows by about 16px; the pinned layout (Product 220px + Total) is covered by existing browser tests, which must be updated, not weakened.
- **Meaning drift:** the Total count is current stock but the estimate is a past average. The tooltip and the `/wk` suffix make that explicit; it is not a stock-out forecast (that is Suggest transfers).
- **Hidden locations:** the estimate includes them, so it can exceed what the visible columns suggest. This is intended and matches Total.

## Open items (not blocking)

- [ ] **Next focus (decided 2026-12-24):** show a per-location estimate inside each cell. This is the next piece of development, after housekeeping. Plan it first (it needs its own section here or a new doc); not yet designed.
- [ ] A weeks-of-cover figure (Total divided by weekly sales) is an obvious next step; not built here.
- [x] Production release order for `read_orders`: approved in production 2026-12-07 (see README).

## Review notes (2026-12-10)

- Security review: no critical or high findings. Medium: no server-side limit on repeated `loadWeeklySales` calls (up to 40 order pages each); only the button's in-flight guard throttles it. `loadForecasts` has the same exposure and the route has no rate limiting for any intent, so a per-shop cooldown is left as a separate decision. `lookbackWeeks` is bounded 1-8 by the settings parser.

## Browser run (2026-12-10, dev app, Simulate sales on)

Passed: the three new tests (Predict Sales follows Refresh; estimates appear under every Total and Refresh clears them, Total stays 72px and the line fits; hiding a location does not change the estimates) and the four pinned-header tests (now with the 72px width). Seen by eye: `≈60/wk` and `≈18/wk` under the totals, the info banner "Simulated sales are on", buttons ordered Refresh, Predict Sales, Suggest transfers.

**Not exercised:** real orders (the dev store has none, so only simulated sales were read); the failure banner (no way to deny `read_orders` on the dev app); the working dialog was too brief to catch with simulated sales (no network read). These are covered by unit tests only. After deploy, press Predict Sales once on production to see real numbers.
