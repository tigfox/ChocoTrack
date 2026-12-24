# Predictive Inventory (plan)

Branch: `feat/predictive-inventory` (from `main` after PR #31). Status: **live in production (2026-12-07).** Built 2026-11-29 (P0-P5 and Revision 2), tested on the dev app, merged in PR #32 and deployed; `read_orders` was added to the production app config and approved by the store, and Predictive Inventory was confirmed working in production by the owner. The browser suite against production passes 27 of 28; the one failure is a test timing race (see inventory_tracker.md, Change 5), not an app fault. Written 2026-11-28.

## Goal

Use each tracked item's recent **consumption** (sales) at a location to raise the amount a suggested transfer brings that location up to, so fast sellers are restocked for what they will actually sell before the next transfer, not just to the static maximum.

## Decisions (agreed 2026-11-28)

| Question | Decision |
|---|---|
| History source | **Spike Shopify first** (phase 0). No app database unless the spike shows Shopify cannot supply it, and that needs a new decision. |
| What is averaged | **Consumption only**: customer sales, as orders fulfilled from that location. Not receipts, transfers or adjustments. (Assembly runs and manual adjustments are out of scope.) |
| Averaging | **Plain mean of weekly consumption** over the lookback. No growth/trend term. |
| How it changes the draft | **Raises the order-up-to level.** The trigger is unchanged: an item is still only drafted when stock is below its minimum. |
| Where it applies | **Per location, with a toggle on Settings** that turns Predictive Inventory on for that location. Sources keep today's surplus rule. |
| Settings | New tunables, and the inventory settings are **combined into one section** (see Settings). |

## The calculation (first version, superseded by Revision 2 below)

Pure functions in a new `app/domain/forecast.ts`, written test-first.

For an item at a location with prediction on:

1. `weeklyAvg` = mean units sold per week over the last `lookbackWeeks` **full** weeks (weeks with zero sales count as zero).
2. `projected` = `ceil(weeklyAvg * coverWeeks * safetyFactor)`.
3. `orderUpTo` = `max(target.max, projected)`, then capped at `target.max * capMultiple` (a runaway guard, see tunables).
4. `suggest.ts` uses `orderUpTo` where it uses `target.max` today. The have/need rule is unchanged: `have = available + incoming + pending`, drafted only if `have < min`, quantity = whole pack multiples up to `orderUpTo`.
5. Not enough history (fewer than `minHistoryWeeks` weeks of life at that location, or no data) means **no forecast**: plain min/max, exactly as today.

The existing `overMax` flag and "rounding can pass the maximum" behavior stay, now measured against `orderUpTo`. A line whose quantity was raised by the forecast is marked as predicted (with the weekly average shown) so the store team can see why it is bigger than max minus stock.

Known limitation of "raise the level only": a fast seller sitting just above its minimum is not drafted early. If that bites, an early-trigger option is a later change, not this one.

## Settings

Settings page gets one **Inventory** section that merges the current inventory settings with the new ones:

- Transfer sources (existing `SourceLocationsCard`)
- Pack sizes (existing `PackSizeCard`)
- **Predictive Inventory** (new card):
  - a toggle per location (default off)
  - tunables, validated at the boundary and saved together:

| Tunable | Default | Range | Meaning |
|---|---|---|---|
| Lookback weeks | 4 | 1-8 | Full weeks averaged. Capped by the order-history window (below). |
| Cover weeks | 2 | 1-12 | Weeks of projected sales to stock up to (restock lead time). |
| Safety factor | 1.0 | 0.5-3.0 | Multiplier on projected sales. |
| Minimum history (weeks) | 2 | 1-lookback | Fewer weeks than this at a location means no forecast. |
| Cap (x maximum) | 2.0 | 1.0-10 | Never order up past this multiple of the maximum. **Proposed by me, not yet confirmed.** |

Stored as one JSON app-data metafield, `$app:inventory/predictive` (`{ enabledLocationIds, lookbackWeeks, coverWeeks, safetyFactor, minHistoryWeeks, capMultiple }`), next to `sources` and `pack_sizes`, with the same load/parse/save pattern in `trackedCatalog.ts` and the same "Reset all settings" coverage. Unknown or invalid stored values fall back to defaults. The reset in `resetSettings.ts` and the Setup guide must be checked so a reset also clears this (and so predictive does not count toward "setup complete").

## Data: the phase 0 spike (do this before building)

Needed: units sold per variant, per location, per week, for the last `lookbackWeeks`.

Candidates, in order of preference:
1. **ShopifyQL** (`shopifyqlQuery`) for sales by variant and fulfillment location, grouped by week. Check the dataset supports location and variant, and its scope and plan requirements.
2. **Orders API**: `orders` with line items and `fulfillments` (the location each item shipped from), paged and summed in code.
3. Inventory adjustment history, only if it can be filtered to sales.

Facts to settle and record in this file:
- Which scope is required (almost certainly `read_orders`) and whether adding it forces merchants to re-approve. **The scope change must be tested on the dev app first, then deployed to production only as tested code.**
- `read_orders` normally exposes only the **last 60 days** of orders, so lookback is capped at 8 weeks and this plan does not need `read_all_orders`.
- How sales are attributed to a location: POS orders have a location; online orders only get one when fulfilled. Unfulfilled orders are not consumption yet. Decide how to treat them.
- Refunds/returns, cancelled orders and draft orders must not count.
- Cost and speed for the tracked set (hundreds of variants): batch with bulk operations or one query per page; cache per request, never per store in a database.
- Whether the dev store (River Sea import) has real orders; if not, a way to create test orders (or a fixture-driven browser test).

Outcome: a short "Spike result" section here, and either a go (route 1 or 2) or a stop for a new decision on snapshots.

## Spike result (2026-11-29, dev store `creeklakeconfections`, API read-only)

Tested with the dev app's current scopes (`read_products`, `read_inventory`, `read_locations`, `read_publications` and their writes):

| Probe | Result |
|---|---|
| `orders`, `ordersCount` | **ACCESS_DENIED**, needs `read_orders` |
| `fulfillmentOrders` | **ACCESS_DENIED**, needs `read_assigned_fulfillment_orders` or `read_merchant_managed_fulfillment_orders` |
| `shopifyqlQuery` (sales by week) | **ACCESS_DENIED**, needs `read_reports` **and** Level 2 protected customer data approval, which is the heaviest route |
| `inventoryLevel.quantities` (names `available`, `on_hand`, `committed`, `incoming`, `reserved`, `damaged`, `quality_control`, `safety_stock`) | Works, but each is a **current value** with an `updatedAt`, not a history. `committed` is units on currently open orders, not units sold last week |
| Inventory history in the schema | `InventoryAdjustmentGroup` / `InventoryChange` (delta, `quantityAfterChange`, reason) exist, but only come back from **inventory mutations**. No root query lists past adjustments; `inventoryItem.inventoryHistoryUrl` is just a link to the admin page |

**Conclusion: the inventory endpoints alone cannot give units sold per week.** The data lives in orders. The least heavy route is **`read_orders`** (no protected-customer-data approval is needed just to read line items and fulfillment locations, and we would not request customer fields). Its 60-day window covers the 8-week lookback cap. The alternative, our own snapshots, still fails the "no database, history from day one" goals.

**Needs your decision:** add `read_orders` to the app scopes (dev app first; production only after tested and reviewed, and the merchant re-approves the scope). Next step once decided: add the scope to the dev app, prove an orders query returns line items with their fulfillment location against real or created test orders, then settle the attribution rules listed above.

### Update 2026-11-29: `read_orders` on the dev app

Added `read_orders` to `choco-track/shopify.app.toml` only (released as dev app version `chocotrack-3`; the production config is unchanged), re-authorized the CLI, and the store approved it. `ordersCount` and `orders` now return data instead of ACCESS_DENIED, and a query selecting `lineItems`, `retailLocation` and `fulfillments { location, fulfillmentLineItems }` validates. The dev store has **0 orders**, so location attribution is not yet proven. Next: create a few test orders (POS-style and shipped, from different locations, one refunded) by hand in the admin, then confirm which field gives the location per line.

### Update 2026-11-29: attribution proven on three test orders

Test orders #1001-#1003 (draft orders marked paid, no POS), one unit of one variant each. Read with `read_orders` only:

| Field | Result | Use |
|---|---|---|
| `lineItems.variant.id` | The real variant id (the SKU was null in this store, so match on variant id, never SKU) | Join to tracked variants |
| `fulfillments.location.name` | Factory, Market Store, Cafe: the location each unit shipped from | **The location to credit a sale to** |
| `retailLocation` | Factory on all three (where the draft was made), not where stock left | **Do not use** |
| `fulfillments.fulfillmentLineItems.quantity` | Units shipped per fulfillment | Units sold, counted when fulfilled |
| `lineItems.currentQuantity` | 0 on the refunded order (#1003), else the quantity | Quantity net of refunds, but it is per order, not per location |
| `refunds.refundLineItems` | Quantity, `restockType` (RETURN) and a restock `location` | Subtract returns from that location |

Rules this settles: sales count when **fulfilled**, at the **fulfilling location**; unfulfilled orders do not count yet; refunds subtract at the refund's restock location; cancelled orders (`cancelledAt`) are skipped. `fulfillmentOrders` is **not** usable (needs `read_assigned_fulfillment_orders`), so `fulfillments` is the source. **Not tested:** real POS orders (the dev store has none), partial fulfillments across two locations, and exchanges. `orders` also needs `status` handling: a filter value of `any` is rejected with a warning, so omit it.

Cost note for P4: one page of orders with nested line items per query; add a `created_at` filter for the lookback window and paginate.

## Phases

| Phase | Work | Done when |
|---|---|---|
| P0 | Spike above; record the result | Route chosen, scope known |
| P1 | `forecast.ts` pure functions + tests (mean, projection, cap, min history, week bucketing) | Tests written first, 100% of the file |
| P2 | `suggest.ts` takes an optional per-variant, per-location `orderUpTo`; tests for raised level, cap, source surplus unchanged, pack rounding, `overMax`, predicted marker | Existing suggest tests unchanged and green |
| P3 | Settings: `predictive.ts` domain (parse, validate, defaults), metafield load/save, `handleInventory` intent, Inventory section merging the cards, new card | Component tests, reset covered |
| P4 | Shopify data read (`salesHistory.ts`) per the spike; wiring into the transfer-draft path only for enabled locations; failure degrades to plain min/max with a visible note, never blocks a draft | Fake-client tests for paging, attribution, exclusions |
| P5 | Transfer UI: predicted lines show weekly average and the reason | Render tests |
| P6 | Browser test on the **dev app**, docs (`README.md`, `inventory_tracker.md`), code and security review | PR opened; you review, merge and deploy; then I run browser tests |

Process rules: tests first for every phase, 80% coverage gate stays, immutable data, small files, and **no untested code to production**.

## Open items (not blocking the spike)

- [x] **Tunables confirmed (2026-12-24):** the owner confirmed the tunables, including the cap (default 2.0x). Predictive Inventory is in use on the live store.
- [x] Kits: no longer relevant; the Assemble and Disassemble features were removed on 2026-12-23.
- [ ] Items that sell only seasonally: a 4-week mean will lag. Accepted for now (plain mean was the choice).
- [ ] Whether the Inventory screen should also show the weekly average and projected level per item (display only). Not in this plan; ask after P5.

## Revision 2: the Friday restock rule (built 2026-11-29)

**Supersedes** "The calculation", the cover-weeks and cap tunables, and the "trigger is unchanged" decision.

### The rule, in the store's words
A retail location must be stocked **between its minimum and its maximum every Friday**. So a transfer draft includes an item if it is **below its minimum now**, or is **expected to fall below its minimum by Friday** because of sales. Quantities aim for the **maximum on Friday**, and an item is **never put more than one pack size above its maximum**.

### Definitions (per variant, per destination location where Predictive Inventory is on)
- `have` = available + incoming + quantity in open drafts (as today).
- `deadline` = the next restock day (Friday) in the **store's time zone**; `days` = whole days from today to it.
- `expected` = `ceil(weeklyAvg * days / 7 * safetyFactor)`: units expected to sell between now and the deadline. `weeklyAvg` is still units sold over the lookback divided by its weeks (the plain mean).
- `projected` = `have - expected`: the stock expected on the deadline if nothing is sent.
- `m` = the variant's pack size.

### Which items are included
Included when `have < min` **or** `projected < min`. Predictive off at that location: only `have < min`, exactly as today. An item with no history or no sales is judged on `have` alone.

### How much
1. Ideal on-hand after the transfer, `ideal = max + expected` (so it sells down to the maximum by Friday).
2. Ceiling, `ceiling = max + m`: **the on-hand level right after arrival never goes above this** (one pack over the maximum, no more).
3. `target = min(ideal, ceiling)`; `q = floor((target - have) / m) * m`.
4. If after `q` the Friday level `have + q - expected` is still below `min`, add one pack **if** that stays at or under the ceiling; if it cannot, flag the line "will still be below the minimum on Friday" and report it as a shortfall.
5. Sources unchanged: they never give more than they hold above their own minimum; whatever cannot be covered is a shortfall.

Worked example (pack 12, min 10, max 30, sells 20 a week, today is Tuesday so `days` = 3, `expected` = 9, have 14): `projected` = 5, below 10, so it is **included** although 14 is above the minimum. `ideal` = 39, `ceiling` = 42, `target` = 39, `q` = floor(25 / 12) * 12 = 24; on-hand 38 on arrival, 29 on Friday. Without the rule nothing would be drafted.

### What changes
| Area | Change |
|---|---|
| `domain/forecast.ts` | A forecast becomes `{ weeklyAvg, expected, days }` (units expected by the deadline), not `orderUpTo`. New pure `daysUntil(now, weekday, timeZone)`. `historyWeeks`, `minHistoryWeeks`, tallying unchanged |
| `domain/suggest.ts` | The `orderUpTo` hook becomes `expectedSales(variantId, locationId)`. New inclusion test (`have < min \|\| have - expected < min`), the target and ceiling above, and a line `reason`: `low` (below min now) or `projected` (will be by Friday). `aim()` is replaced for predictive locations; the plain path is untouched |
| Tunables (`domain/predictive.ts`) | **Remove** cover weeks and cap multiple (the pack-size ceiling replaces the cap). **Add** restock day (default Friday). Keep lookback 4, safety factor 1.0, minimum history 2. Old saved values are ignored and defaulted |
| Time zone | Read the shop's IANA time zone (`shop { ianaTimezone }`, no new scope) so "today" and "Friday" are the store's, not the server's |
| Settings > Predictive Inventory | Restock day select replaces Cover and Cap; the explanation text describes the Friday rule |
| Suggested transfers | Line wording: "below the minimum now", or "expected to be below the minimum by Friday (about N sold by then)". A line that cannot reach the minimum by Friday says so |
| Simulate sales | Same rates (percent of maximum a week); its text is rewritten for the Friday rule. Effect depends on the weekday it is tested on, so show "days to Friday" on the card |
| Docs, `inventory_tracker.md`, README | Rewrite the rule description |

### Phases (tests first, same branch)
| Phase | Work |
|---|---|
| R1 | `daysUntil` and the new forecast (`expected`) with tests: every weekday, a Friday, month/year ends, a time zone ahead of and behind UTC around midnight |
| R2 | `suggest.ts`: inclusion, target/ceiling, pack rounding, the "add one pack" step, shortfall wording, and that predictive-off locations behave exactly as before (existing tests unchanged) |
| R3 | Settings: new tunable set and validation, parser migration, form, card text; `planTransfers` and `loadForecasts` wiring; simulation text |
| R4 | Suggested transfers wording and the shortfall line; render tests |
| R5 | Docs, review, then a dev-app browser check on a few different weekdays (the result depends on the day) |

### Decisions (confirmed 2026-11-29)
1. On the restock day itself the target is next week's; the **day is a setting** (default Friday).
2. One restock day per store.
3. Sales are spread evenly over the week (weekends are busier in retail; not modelled yet).
4. The one-pack ceiling applies to stock on arrival.
5. No "low by Friday" mark on the Inventory page. **Sales history is read only when asked** (opening Suggest transfers or creating drafts), kept until Refresh, because it is network-expensive. The button shows the count from current stock only.
6. Predictive stays per location, off by default.

### Assumptions as first written
1. **On a Friday**, the target is **next** Friday (7 days), since a draft made on Friday cannot arrive for today. (The alternative is to treat today as the deadline, which makes today's stock the only thing that matters.)
2. **One restock day per store**, not per location, and it is a setting (default Friday).
3. **Transfers arrive before the deadline** and sales between now and the deadline are the plain weekly mean spread evenly across days. No weekday pattern (a busy Saturday is not modelled).
4. The **ceiling counts stock on arrival**, not stock on Friday: "one pack over the maximum" is judged on the shelf the moment the transfer lands.
5. **Inventory page**: no new badge for "will be low by Friday" in this change; only the transfer draft changes. (A "Low by Friday" cell mark is a possible follow-up.)
6. Predictive stays **per location, off by default**; plain locations still fill from below the minimum to the maximum.

### Risks
- A forecast from 4 weeks of sales misses promotions and seasonality; the safety factor is the only lever.
- Time zone mistakes would shift the deadline by a day near midnight; covered by tests in R1.
- Items that sell faster than one pack over the maximum can cover in a week will still show "below the minimum on Friday"; that is the intended signal that max or pack size is too small.

## Known limitations (accepted 2026-11-29)

These are deliberate and are repeated in `inventory_tracker.md` (Change 5) so the store team knows them.

- **Window edge.** Sales are found by the order's *creation* date but counted when a fulfillment *ships*. An order created before the lookback window and shipped inside it is not counted; an order created inside it and not yet shipped is not counted yet. Accepted: at a four-week lookback the effect is small and it errs low.
- **Long orders are cut.** Each fulfillment and each refund is read up to **50 line items**; any lines beyond 50 on a single fulfillment or refund are **silently left out** (there is no warning on screen), so a very large order undercounts those variants. Ordinary retail orders are far below this; a wholesale-style order of more than 50 different variants in one shipment is the case to watch. To lift it, page the nested line lists or raise the limit (the query cost rises with it).
- **Order read.** The whole lookback window is read: 100 orders a page, following Shopify's pages to the end, with no order cap. Newest first. Shopify's GraphQL cost limit can throttle a big read; the app then waits (2, 4, 8, 16, then 30 seconds) and retries, and the banner says how long Shopify slowed it. Two safety valves stop a read that is not ending: 90 seconds, or 200 pages (20,000 orders). A read that stops keeps what it read, and the banner says why and how many days it covered. If the very first page stays throttled, the read fails with a message ("Shopify is limiting how fast the app can read right now"). The 1,000-order limit of earlier versions was the app's own guard, not a Shopify limit; it is gone (2026-12-10). Only orders with a shipped or partly shipped fulfillment are read (`fulfillment_status:shipped OR partial`), which keeps unfulfilled orders out of the count. When a read stops early, averages are divided by the days it actually covered (from the oldest order read), not the full lookback, so they are not biased low; if that is under the minimum history, there is no estimate or forecast. (Changed 2026-12-10.)
- **Even sales across the week.** No weekday pattern: weekends, which are busier in retail, are not weighted yet.
- **Orders only go back about 60 days** with `read_orders`, which is why the lookback is capped at 8 weeks.
- **Create-time re-read.** Creating drafts reads sales again on the server, so the drafts can differ from the list that was shown if orders arrived in between (the answer says so if sales could not be read).
