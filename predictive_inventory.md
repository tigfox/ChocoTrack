# Predictive Inventory (plan)

Branch: `feat/predictive-inventory` (from `main` after PR #31). Status: **plan only, nothing built.** Written 2026-11-28.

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

## The calculation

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

- [ ] Confirm the **cap** tunable (default 2.0x) is wanted.
- [ ] Kits: sales of a sampler kit consume minis through assembly, not directly. Out of scope now; revisit if mini forecasts look low.
- [ ] Items that sell only seasonally: a 4-week mean will lag. Accepted for now (plain mean was the choice).
- [ ] Whether the Inventory screen should also show the weekly average and projected level per item (display only). Not in this plan; ask after P5.
