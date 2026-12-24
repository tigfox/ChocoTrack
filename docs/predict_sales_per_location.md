# Predict Sales per location (plan)

Status: **built 2026-12-24 (L1 to L5, branch `feat/predict-sales-per-location`); the owner accepted all the default answers below. Waiting for review, then the dev-app browser run (L6).** Extends [`predict_sales_button.md`](predict_sales_button.md) (built and in use), which shows one weekly figure per item under **Total**.

## Goal

After **Predict Sales** is pressed, each location cell on the Inventory page also shows the average units sold a week **at that location**, to the right of the in-stock number, in the same smaller, lighter text as the weekly line under Total.

```
Total          Warehouse                 Factory
 321           140   ≈6/wk               85   ≈3/wk
 ≈12/wk        min 100 / max 300         min 50 / max 120
```

Nothing else about the page changes. Total keeps its all-locations figure.

## Decisions (made by the owner, 2026-12-24)

| Question | Decision |
|---|---|
| Placement | To the **right of the current in-stock number** in each location cell, on the same line as the count (the bold first line of the cell). |
| Style | The existing `.inv-weekly` look: 11px, normal weight, `#6d7175`. Reuse the class; do not add a second style. |
| When it shows | Only after **Predict Sales** has run, like the Total line. **Refresh** clears both. |

## Good news: no new data read

`loadSales` already returns `variantId -> locationId -> units` (fulfilled orders credited to the shipping location, minus restocked returns). The per-item figure is made by adding the locations up (`weeklySalesByVariant`); the per-location figures are the same numbers before they are added. So:

- **No new Shopify query, no new scope, no `shopify.app.toml` change, no merchant re-approval, same single orders read per press.**
- The number matches what Suggest transfers already uses as `weeklyAvg` at a location (`forecastFor`: units at the location divided by the variant's history weeks, with the same minimum-history rule). The two screens will never disagree.

## Design

**Pure domain (`domain/weeklySales.ts`, tests first):**
- New `weeklySalesByLocation({ variants, sales, settings, now, coveredWeeks })` returning `Readonly<Record<variantId, Readonly<Record<locationId, number | undefined>>>>`. For each tracked variant it works out the history weeks **once** (the same expression `weeklySalesByVariant` uses) and divides each location's units by it; `undefined` for every location when the variant is under the minimum history. Untracked variants are skipped. Locations with no sales get `0`.
- Pull the "weeks for this variant, or undefined" step into one small shared function so Total and the per-location figures cannot drift apart. `weeklySalesByVariant` keeps its signature and result.
- `formatWeekly` is reused as is (`≈12/wk`, `<1/wk`, `0/wk`, `-`).
- Which locations get a figure: every location that has any sales in the read, plus every location the app shows. The domain function does not know about the page's columns; it returns what the sales map holds, and the table looks up its visible ones.

**Server:**
- `shopify/loadWeeklySales.ts`: `WeeklySalesResult` gains `byLocation: WeeklySalesByLocation`, built from the same `sales` map in both paths (real orders and simulated). `weekly` is unchanged. The failure and no-variants results return `byLocation: {}`.
- `lib/handleInventory.ts`: the `loadWeeklySales` response gains `weeklySalesByLocation` (optional field next to `weeklySales`). Same intent, same validation, no new request parameters.
- Response size: tracked variants x locations small numbers; negligible next to the report itself.

**Client:**
- `lib/requestWeeklySales.ts` and `hooks/usePredictSales.ts`: carry `byLocation` next to `weekly` (a failed read still clears both). A server that is a version behind (no `weeklySalesByLocation` in the response) gives `{}` and the page shows only the Total line, so a half-deployed state cannot break the table.
- `InventoryView.tsx` passes `weeklyByLocation` to `InventoryTable`.
- `InventoryTable.tsx` passes each row its `variantId -> locationId` figures; `VariantRow.tsx` passes the one figure to `ReportCell` (new optional prop `weekly?: { value: number | undefined }`, same shape as the Total prop).
- `ReportCell.tsx`: the count line becomes a small inline row, the count first, the weekly figure after it:
  `<div class="inv-count-row"><s-text type="strong">140</s-text><span class="inv-weekly">≈6/wk</span></div>`.
  A new rule `.inv-count-row { display: flex; align-items: baseline; gap: 6px; }` sits next to `.inv-weekly` in the table's CSS string. The same row is used in the "no target" cell variant (`140 ≈6/wk` above "no target"), since a location without targets still sells.
- Not shown in **edit mode** (the cell there is a different layout: "N available" and two number fields) and not in cells that do not exist for the location.
- Title (tooltip) on each figure: "Average units sold a week at this location over the lookback (Predict Sales)". The `-` figure keeps "Not enough sales history for an estimate". The Total header tooltip text gains "Each location shows its own average beside its count."
- **Width:** location cells are already at least 120px; `140` plus `≈6/wk` needs about 70px. No column width change and no change to the pinned Product and Total offsets (the Total column already widens for its weekly line).

**Not changed:** the Total weekly line, Suggest transfers, forecasts, settings, scopes, setup, `shopify.app.toml`.

## Phases (tests first, 80% gate stays, immutable data, files under 400 lines)

| Phase | Work | Done when |
|---|---|---|
| L1 | `weeklySalesByLocation` in `weeklySales.ts` plus tests: sums to the same total as `weeklySalesByVariant` (before rounding), exact-age division, under minimum history gives `undefined` everywhere, zero-sales location, untracked skipped, `coveredWeeks` shortens the window, a location that appears only in the sales map | RED then GREEN; `weeklySalesByVariant` tests unchanged |
| L2 | `loadWeeklySales` returns `byLocation` (real, simulated, failed, no variants); `handleInventory` response field; `requestWeeklySales` and `usePredictSales` carry it; old-server response without the field gives `{}` | Existing handler and request tests green |
| L3 | `ReportCell` count row and `.inv-count-row` CSS; `VariantRow` and `InventoryTable` plumbing; render tests: figure to the right of the count, each label case (`≈N/wk`, `<1/wk`, `0/wk`, `-`), no-target cell, nothing before Predict Sales, nothing in edit mode, low and over cells keep their badges and mark | Existing table and view tests green |
| L4 | `InventoryView`: Refresh clears the per-location figures with the Total ones; a stale answer is discarded (same ticket pattern, already there) | Render tests for Refresh and for a failed read |
| L5 | Docs: `docs/predict_sales_button.md` (status line and open items), `inventory_tracker.md`, README screens line, the **public** page `app/routes/docs.predictive-inventory.tsx` "Predict Sales" section (text, the `≈12/wk` explainer and the caption), and a **new screenshot** to replace `public/docs/images/12-predict-sales.png` (taken on the dev app, no real customer data). `npm run typecheck && lint && build && test:coverage`, code-reviewer pass | PR opened |
| L6 | After the owner merges: dev-app browser tests (below), then the owner deploys, then browser tests on production | Checklist passes |

## Browser tests (dev app, `./start.sh`, `--config shopify.app.toml`)

Added to the existing `Inventory: Predict Sales` group in `e2e/` (the current tests only look at `td.inv-total .inv-weekly`, so they keep passing: the new figures are inside `.inv-cell`).

1. Before pressing Predict Sales: no `.inv-weekly` anywhere.
2. After pressing it: each visible location cell shows a figure in the same row as its count; the Total figures are unchanged.
3. With **Simulate sales** on, a location's figure follows the rates set for it on Settings; the sum of a row's location figures is close to its Total figure.
4. A variant younger than the minimum history shows `-` in every cell and in Total; a location with no sales shows `0/wk`.
5. Hide a location with the column checkboxes: its figures go with it; Total does not change.
6. Refresh clears every figure, cells and Total; pressing Predict Sales again brings them back.
7. A cell with the **Low** or **Over max** badge keeps its badge, left mark and the figure; nothing clips at 120px.
8. Edit mode (Done editing and back): no figures inside the editing cells; they return afterwards.
9. The existing pinned header, Product and Total tests still pass unchanged.

## Deployment

Same as the Predict Sales button: build and test on the **dev app**, I open the PR, **you review and merge**, you deploy with `deploy/local-deploy.sh --host ...` (production gets only tested, reviewed code), then I run the browser tests against production. Rollback is the previous image digest; nothing is stored, so there is no data to undo.

## Risks and accepted limits

- **Same limits as Predict Sales and Predictive Inventory:** sales are windowed by order creation date but counted when fulfilled; orders reach back about 60 days (lookback stays capped at 8 weeks); a fulfillment or refund with over 50 lines is cut silently; a cut-off read shortens the window and shows a note.
- **Net returns:** Total nets returns at one location against sales at another; a location's own figure never goes below zero (the rule Suggest transfers uses), so in that rare case the locations can add up to a little more than Total.
- **Rounding:** each figure is rounded on its own, so a row's location figures may not add up to its Total (three locations at 0.4 each show `<1/wk` three times, while Total shows `≈1/wk`). Accepted; the tooltip says these are averages.
- **Slow sellers look flat.** At one location a weekly average is often below 1, so many cells will read `<1/wk`. See question 2.
- **Hidden or unknown locations:** units sold from a location the page does not show count in Total but have no cell of their own, so the visible figures can add up to less than Total. Same behavior as the Total count today.
- **Visual noise:** four locations x many rows is a lot of small text. Keeping the text small and light is the mitigation; question 1 offers a quieter option.
- **Cost:** none added; one orders read per press, kept until Refresh.

## How the build differed from the plan

- `weeklySalesByLocation` returns only locations that sold something; a small tested helper `locationWeekly(weekly, byLocation, variantId, locationId)` turns that into the cell figure (`0` for a location with no sales, `undefined` / `-` when the item has no estimate). The server never needs to know which columns the page shows.
- A server that sends no per-location data (a version behind) leaves `byLocation` out of the request result and the page shows only the Total line, rather than a `0/wk` in every cell.
- A **no-target** cell shows the figure only when the location holds stock or sold something, so a place that neither stocks nor sells an item stays quiet.
- Two existing loader assertions (`toEqual`) gained the new `byLocation` field; no behavior they check changed.

## Open questions for the owner (answered 2026-12-24: the defaults, in bold, were accepted)

1. A location with **no sales** shows **`0/wk`**, as Total does. Alternative: leave it blank to cut down on text, so only locations that sold something show a figure.
2. Slow movers: keep the existing wording (**`<1/wk`** when under half a unit), or show one decimal below 10 (`≈0.4/wk`) in the location cells only? One decimal would be more useful at a single location but would not match the Total line.
3. Items with too little history show **`-`** in every cell as well as in Total. Alternative: show it in Total only.
4. Predict Sales also covers locations whose column is hidden (Total includes them). Confirm that hidden columns simply get no figure, **as planned**.
