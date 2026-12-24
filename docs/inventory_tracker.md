# Inventory Tracker - Plan and Status

A second section of ChocoTrack, and its main purpose: watch selected inventory against per-location targets, flag what is low, and suggest transfers between locations. The Sampler Builder that once sat beside it was removed on 2026-12-23; its history is in `deprecated/sampler_builder.md`.

**Update (2026-12-08): the setup guide, Predictive Inventory and a fix for new installs listing every product as tracked (#34, see "Found on the live store" below) are merged and deployed; 28 browser tests pass against the deployed build. Earlier update follows.** **Update (2026-11-27): the setup guide and Reset all settings are built and tested on the dev app, in PR #31, not yet merged or deployed (see Change 4 and `inventory_onboarding_plan.md`); the dev store was reset for onboarding tests; `./start.sh` starts the dev server. Earlier status follows.** **Status (2026-11-24): development is done and deployed (follow-ups since 2026-11-24: Pack Size groups, an Untracked checkbox per variant, a warning before Done editing drops unsaved rows, and an Add products list sorted by title with Show more; see the Change 2 and Change 3 sections). 731 unit tests and 22 browser tests pass. Next is the live store (`StoreTasks.pdf`, then install). Earlier status (2026-11-24): all development is done, the app is live and hardened at `https://chocotrack.franson.nyc`, and the owner has tested Inventory, Assemble, Disassemble, Settings and printing on it in the dev store (all good). Next is acceptance testing by the store team using the checklist below.** Phases I0 to I6 (2026-11-13) plus the follow-up changes of 2026-11-17 are complete: draft-transfer links, pack sizes (called "Send in multiples of" then, "Pack Size" since 2026-11-24), a folded-up Settings page titled "ChocoTrack Settings", and typed kit sizes (1 to 48). (547 unit and render tests passed at that time.) See `deprecated/sampler_builder.md`, Phase 7 and "Security review", for hosting, the review and what is deferred (custom distribution for the real store, a larger Droplet, a second dev store for the cross-shop test).

## Decisions (from the store team)

| Area | Decision |
|---|---|
| Purpose | Track selected inventory per location, show low stock, and suggest transfers. |
| Unit tracked | A **variant** (each variant has its own inventory record). One flavor can have a Full variant (about 400 bars) and a Mini variant (about 2000) with separate counts and targets. The real store mixes variants and separate products; both work because every row is a variant. |
| Selection | A private **product metafield flag** `choco_track.tracked` (true/false), set from the app or the Shopify admin, hidden from customers. Shopify can only search by a metafield on products, not on variants (found in Phase I0), so the flag sits on the product. A variant is **tracked** once it has a target at one or more locations, so Full and Mini variants of the same flavor are still tracked separately: set targets on the Mini variant and leave the Full variant empty if only minis matter. |
| Targets | A **minimum and maximum per variant per location**, in a variant metafield `choco_track.targets` (JSON, keyed by location id). No app database for business data. |
| Count shown | **Available**, with **incoming** (stock in transit) shown beside it. Low means available is below the minimum. |
| Alerts | **In the app only**: a banner on the Inventory page and a count on the sidebar link. No email, Slack or background jobs in v1. |
| Transfers | The app **suggests** them. A button creates a **draft transfer in Shopify** for a person to review and mark ready. Nothing is created without a click. |
| Transfer sources | Locations designated as **sources** in Settings (for example Warehouse and Factory). Everything else is a destination. |
| Report layout | Rows are tracked variants down the left, then a narrow **Total** column (units in all locations). Columns are stock locations across the top. Each cell shows the count and its target. The header row, Product and Total stay in view while scrolling. |
| Locations | All active locations are columns. Staff can hide some; the choice is remembered per browser. |
| Editing | Inline, in the report table: the tracked flag, minimum and maximum. Shopify admin still works too. |
| Scale | Roughly 100 to 500 tracked variants and about four locations. Needs search, filters and paging in the table. |

## Screen: Inventory report

```
Inventory                                   [Suggest transfers (3)]   [Add products]
! 5 items are below their minimum  (Show only low)

Search...   Collection [All v]   [x] Low only   Locations: Warehouse, Factory, Market, Cafe [hide...]

Product / variant              |  Warehouse        |  Factory         |  Market Store    |  Cafe
-------------------------------+-------------------+------------------+------------------+---------------
Rum Caramel - Full             |  420  min 300/500 |  35  min 50/150  |  12  min 20/60   |  8  min 10/40
                               |                   |  +40 incoming    |                  |
Rum Caramel - Mini             |  2100 min 1500/2500| ...
```

- Each cell: the available count, then `min / max`, with incoming and draft quantities beneath when present.
- Cell state: **low** (below minimum, critical tone), **ok**, **over max** (subdued note), and **not tracked here** (dash) when no target is set for that location.
- Left column stays visible when scrolling across locations. Rows are grouped under the product name when a product has several tracked variants.
- An **Edit targets** mode swaps each cell for two number fields (min, max). Changes save per row.
- **Add products** opens a search (name, SKU, barcode, collection filter) with checkboxes that flag or unflag products, then shows that product's variants so targets can be set. Variants of a flagged product that have no targets are hidden by default; a **Show variants without targets** toggle reveals them.
- A product flagged a few seconds ago may not appear in Shopify's search yet (about 10 seconds). The app adds it to the table straight away so nothing looks lost.

## Screen: Suggested transfers

Opened from the report. Grouped by origin to destination; each group lists variants and quantities, with **Create draft transfer in Shopify** per group (and one for all).

How a suggestion is worked out, per tracked variant per destination location:
1. If `available + incoming + in-draft < min`, the need is `max - (available + incoming + in-draft)`.
2. Sources are tried in the order set in Settings. A source can give only what it has above its own minimum, so a transfer never pushes a source below target.
3. If sources cannot cover the need, the suggestion shows the shortfall instead of hiding it.
4. Drafts the app created earlier (tagged `choco-track`) count as pending, so the same suggestion does not reappear after someone clicks the button.

## Screen: Settings additions

- Choose **source locations** and their order (stored in app-owned metadata on the app installation, not in a database).
- Nothing else is configured here in v1; targets live in the report.

## Technical design

- **Reads:** `products(query: "metafields.choco_track.tracked:true")` (needs the flag definition to be filterable, which the app creates on first use), with each product's variants, their `inventoryItem.inventoryLevels` quantities (`available`, `incoming`) per location, and the targets metafield, in one paged query. Then keep only variants that have targets.
- **Writes:** `metafieldsSet` for the product flag and the variant targets. The targets JSON is edited with `compareDigest` so two people editing the same variant cannot silently overwrite each other (the second gets a "changed, reload" message, like the stale-stock check in the sampler).
- **Transfers:** `inventoryTransferCreate`, which makes a **draft** and needs the `write_inventory_transfers` scope. In API 2026-07 it requires an idempotency key, so one key per click prevents double-creating. Drafts are read back with `inventoryTransfers` for the pending quantities.
- **Alerts:** computed when the page loads from the same read, so there is no scheduler. The sidebar count is computed in the app layout and cached briefly (about 60 seconds, in memory) so every page view does not cost a full read.
- **New scopes:** `read_inventory_transfers` and `write_inventory_transfers`. Reading transfers is denied without the read scope (confirmed in I0). Existing scopes already cover inventory and products. The dev store did not prompt for permissions on the earlier scope change; confirm the same here in I2. At production deploy the store team approves them.
- **Sidebar count:** Shopify's nav accepts plain links only (no badge), so the count goes in the link text, for example "Inventory (5)".
- **Same rules as the sampler:** the server never trusts ids or numbers from the browser (validated input, 64 KB body cap), errors show next to the person's work instead of replacing the page (`fetchJson`), and logs hold only error name and message.
- **Domain code stays pure and tested first:** targets parsing, status per cell, alert counts, and the suggestion engine live in `app/domain/` with no Shopify imports.

## Phases (TDD, 80%+ coverage; no browser tests unless asked)

| Phase | Work | State |
|---|---|---|
| I0 Spike | Done 2026-11-13. See results below. | **Done** |
| I1 Domain | Done 2026-11-13. Pure, tested logic in `app/domain/`: `targets.ts` (parse, validate, serialize, set), `tracking.ts` (cell status, low-item summary, flagged products without targets), `suggest.ts` (transfer suggestions). 48 new tests, no Shopify calls. | **Done** |
| I2 Shopify layer | Done 2026-11-13. `app/shopify/trackedCatalog.ts` (read the report), `inventoryWrites.ts` (flag, save targets with the conflict guard, create draft transfer, save source locations, search products to flag). Unit tests plus a live test against the dev store. The two transfer scopes are added to the app config. Creating draft transfers could only be unit-tested (the CLI token has no transfer scope); it is verified through the running app. | **Done** |
| I3 Report UI | Done 2026-11-13. `/app/inventory` (now the app's home page): table with locations as columns, counts, targets, incoming and draft quantities, low/over badges, search, low-only and show-without-targets filters, hide-location checkboxes (remembered per browser), "Show more" paging, banners, sidebar count in the link text. | **Done** |
| I4 Editing | Done 2026-11-13. **Edit targets** mode with min and max fields per location and per-row Save and Reset; **Add products** dialog to flag and unflag products; edit-conflict, validation and dropped-connection messages. | **Done** |
| I5 Suggestions and Settings | Done 2026-11-13. **Suggest transfers** dialog (per route and create-all, creating drafts only); **Transfer sources** card on the Settings page with ordering. | **Done** |
| I6 Hardening | Done 2026-11-13: review of the new routes, live check of Shopify query cost at full batch size, refusal to suggest when draft transfers cannot be fully read, docs. Deploy itself waits for the Droplet; the production config example already lists the new scopes. | **Done (deploy pending)** |

## As built (I2 to I6)

- **Screens:** Inventory (home) and Settings (Assemble and Disassemble were removed on 2026-12-23). The sidebar link reads "Inventory (3)" when three tracked variants are low; the count is looked up in the background and kept for a minute.
- **Reads** (`app/shopify/trackedCatalog.ts`): flagged product ids from Shopify's search, then products with variants and targets in batches of 10, then available and incoming quantities per location in batches of 25, then the app's own draft transfers, plus the saved source locations. A failure to read drafts never blocks the report: it shows a notice and hides suggestions. More than 50 open drafts from the app also hides suggestions, because some would be missed.
- **Writes** (`app/shopify/inventoryWrites.ts`, behind one endpoint `/app/api/inventory`): flag or unflag a product, save a variant's targets, save source locations, create draft transfers. Everything the browser sends is validated first (`app/lib/inventoryInput.ts`).
- **Edit conflicts:** a variant's targets are saved with the version marker they were read with. If someone else saved in between, the save is refused with "Someone else changed these targets. Reload the page..." and nothing is overwritten.
- **Creating drafts:** the server ignores any quantities from the browser and recomputes the suggestions from fresh Shopify data before creating anything. One draft per route, tagged `choco-track`, with a per-click idempotency key. Drafts are never marked ready by the app.
- **Flag lag:** Shopify's product search takes about 10 seconds to reflect a flag change. A product flagged or unflagged on screen stays that way across a refresh until the search catches up.
- **Hidden locations:** hiding a column hides it from the table only. Targets at hidden locations are kept when a row is saved, and alerts and suggestions still count every active location.
- **Not in v1 (as agreed):** email or Slack alerts, count history, marking transfers ready.

## Checks done without a person

- 462 unit and server-render tests, typecheck, lint and build clean; coverage 99% statements.
- Live tests against the dev store (`npm run test:live`, 5 tests): flag a product, save targets, prove the edit-conflict guard refuses a stale save, read the report, read a full batch within Shopify's query cost limit, plus the earlier sampler tests. Test data is cleaned up.
- The running dev server accepts the new routes (they answer with Shopify's sign-in bounce when called without a session).

**Not checked (needs a person):** clicking through the screens, creating a real draft transfer (the CLI token used for live tests has no transfer permission, so this path is covered by unit tests only), and whether the dev store grants the two new transfer scopes without a prompt.

## Human test checklist (dev store)

1. Reload the app. If Shopify asks to approve new permissions (inventory transfers), approve them. The page should open on **Inventory** and look empty ("Nothing is tracked yet").
2. **Add products**: search for "Rum Caramel" and click **Track**. The table should switch to edit mode with that product's variants showing.
3. Enter a minimum and maximum for two locations (for example min 30, max 100) and click **Save** on the row. Reload: the targets stay. Try min 50, max 10: you should get a message and nothing is saved.
4. Make a stock level fall below its minimum (adjust inventory in Shopify), click **Refresh**: the cell shows **Low**, a red banner appears at the top, and the sidebar link shows a count within about a minute.
5. On **Settings**, add a source location (for example Warehouse) under **Transfer sources** and **Save sources**.
6. Back on Inventory click **Suggest transfers**. You should see a route like Warehouse to Market Store with quantities that take the destination up to its maximum without taking the warehouse below its own minimum. Click **Create draft in Shopify**, then open Transfers in Shopify: a draft tagged `choco-track` should exist. Back in the app the cell now shows "+N in draft" and the suggestion is gone. Quantities are whole packs of each variant's group size, default 1 (a line rounded up past the maximum says so), and the modal shows an **Open draft** link per draft that opens it in Shopify (check that the link lands on the draft).
7. Open the same variant in two browser tabs, save different targets in each: the second save should be refused with the "Someone else changed these targets" message.
8. Hide a location with its checkbox: the column disappears and the targets for it are still there when you show it again.
9. The sidebar shows only Inventory and Settings (the sampler screens were removed on 2026-12-23).
10. **Settings** (titled "ChocoTrack Settings"): Transfer sources and Pack Size each open and close with their triangle and start closed. Make a pack size group, add variants, save, reload (it stays) and see the suggestions change. Edit a field, fold the card, reopen it: the edit is still there.

Please report anything that looks wrong; the likeliest trouble spots are the table layout in the Shopify admin (column widths and the sticky left column) and the exact wording of messages.

## Phase I1 behavior (as built)

- **Targets:** whole numbers with `0 <= min <= max <= 1,000,000`. Saved JSON is read leniently (bad entries dropped, never an error) and written with sorted keys, so the same targets always produce the same text. No targets left means the metafield is removed.
- **Cell status:** `low` when available is below the minimum, `over` above the maximum, `ok` otherwise (both bounds inclusive), `untracked` when there is no target. A location that does not stock the item counts as 0 available, so it is low whenever the minimum is above 0. A low cell is marked **covered** when incoming plus pending stock reach the minimum, so the report can say "low, restock on the way".
- **Alert summary:** counts variants with any low location, low cells, and variants not yet covered. The sidebar count uses the variant count.
- **Suggestions:** per variant and destination, if `available + incoming + pending` is below the minimum, the need is `max - that total`. Sources are tried in the configured order, and each can give only what it has above its own minimum. A source with no target for the variant can give all of its stock, so give every source a target if it should keep a floor. Source locations are never destinations, even when low. Destinations are served in location order, so an earlier one gets first call on a shared source. What no source can cover is reported as a **shortfall**, flagged when the destination is still below its minimum afterwards. One suggested transfer per origin and destination, with a line per variant.

## Phase I0 results (2026-11-13, dev store)

| Question | Result |
|---|---|
| Can variants be searched by a variant metafield? | **No.** Shopify refuses the "filterable" setting on variant metafield definitions, and a variant search with a metafield filter silently ignores it and returns unrelated variants. So the flag cannot live on the variant. |
| Can products be searched by a product metafield? | **Yes**, once the definition is created as filterable: the filter returned exactly the flagged product. A newly set flag took about 10 seconds to appear in search. |
| Are incoming quantities readable? | **Yes.** `available`, `incoming` and `on_hand` come back per location in the same read as the variants. |
| Can transfers be read or created? | Reading is denied without `read_inventory_transfers`; creating needs `write_inventory_transfers` (and, from API 2026-04, an idempotency key). Both scopes will be added. |
| Can the sidebar link show a count badge? | **Not documented.** The nav is plain links; the count goes in the link text. |
| Is the new scope granted automatically in the dev store? | **Not yet checked.** It needs the app to change scopes, which I held back until code uses it. Confirm in I2. |

The spike created and deleted its test definitions and metafields; the dev store has no leftovers.

**Found on the live store (2026-12-08):** on a store that had never flagged a product, the filterable definition did not exist, Shopify ignored the metafield filter, and the Inventory report and Reset all settings treated every product as flagged. Fixed: every read of the flagged products first makes sure the definition exists (`ensureFlagDefinition` in `trackedCatalog.ts`), and a read that had to create it returns no products.

## Risks and open items

- **Flag on the product, targets on the variant.** A flagged product's variants all appear as candidates; only those with targets are tracked. If staff flag a product but never set targets, it shows nothing by default, so the report explains this with a banner ("2 flagged products have no targets yet").
- **Pending drafts.** Draft transfers do not count as incoming until marked ready, so the app adds its own drafts to the pending quantity. Drafts made by hand in Shopify are not counted unless tagged.
- **Source can itself be low.** Suggestions never take a source below its own minimum, so a low source simply shows a shortfall.
- **Deleted or renamed locations.** Targets for a location that no longer exists are ignored; they are never deleted automatically.
- **Alerts need someone to look.** With in-app alerts only, nobody is told while the app is closed. Email or Slack would need a scheduled job on the Droplet; that is a later step if wanted.
- **To confirm with the store team:** should Inventory be the app's home page (first in the sidebar and the landing page)? I assume yes, since it is the main purpose.

## Update: transfer links and pack sizes (built 2026-11-17, waiting for human testing)

Two changes to suggested transfers, both built test-first. 516 unit and server-render tests pass, typecheck, lint and build are clean, coverage 99%. Nothing has been clicked through in a browser.

### Change 1: link to the store's transfer page after a draft is created

- After **Create draft in Shopify** (or **Create all**), the Suggested transfers modal shows a **Draft transfers created** section: one **Open draft: Warehouse to Market Store** link per draft (new tab), plus **All transfers in Shopify**. The links stay after the suggestion drops off the list.
- The link is `https://admin.shopify.com/store/<store>/transfers/<id>`, built on the server side of the page from the session's shop domain (`app/lib/transferLinks.ts`). A bad id shows plain text with no link; an unknown store shows no links at all.
- **To verify by hand:** that this URL shape opens the draft in the admin. If it does not, the fix is one line in `transferLinks.ts` (the list link is the fallback).

### Change 2: ship in pack sizes ("Pack Size")

**Rule (confirmed 2026-11-17):** a transfer quantity is a whole multiple of the variant's pack size, the highest that does not go over the maximum. **No location is left below its minimum:** if rounding down would leave the destination below its minimum, the quantity rounds **up** to the smallest multiple that reaches it, even past the maximum, and the line says "rounded up to a full box so <location> stays at its minimum". Each source gives whole multiples only (its spare stock above its own minimum is rounded down). If the sources cannot supply enough whole multiples to reach the minimum, the destination shows as a still-low shortfall; the app never ships a partial pack.

**Setting (changed 2026-11-24):** Settings page, **Pack Size** card. A **default pack size** (built in: 1) and any number of **groups**. Each group has its own pack size (whole numbers 1 to 1,000) and a list of the variants that ship in it, added with **Add products** (search by name, SKU or barcode, optionally within a collection, with an **Add all N shown** button for things like the minis). A variant is in at most one group (adding it to another moves it); a variant in no group uses the default. Nothing is matched by name. Stored with the app installation (`$app:inventory` / `pack_sizes`, as variant ids), no database; until someone saves, everything ships one at a time. The earlier by-name setting (`multiples`) is no longer read.

**Where it applies:** `app/domain/packSizes.ts` (parse, validate, look up by variant id, move variants between groups), `app/domain/suggest.ts` (the rounding), `planTransfers` (shared by the screen preview and the server, which recomputes on fresh data before creating anything, so the draft always matches the preview).

### Change 3: switch single variants off ("Untracked", 2026-11-24)

**Why:** flagging a product put *all* of its variants in the report, and then warned when a product had no targets, even when the store only cares about one or two variants (for example a 60g bar but not its multipack variants).

**What it does:** every variant row on Inventory has an **Untracked** checkbox. Ticking it saves immediately (no Save button) and switches that variant off:
- it is **not shown** in the table (a **Show untracked variants (N)** filter brings switched-off variants back, dimmed, so the switch can be undone);
- it is **not alerted on**: not in the low-stock summary, the red banner or the sidebar count;
- it is **not suggested** for transfers, and a **product whose variants are all switched off is not listed** under "N tracked products have no targets yet";
- it is **not counted** in "Show variants without targets (N)".
Its saved targets are kept, so unticking the box restores it as it was.

**Stored as** the variant metafield `choco_track.untracked` (boolean), written by the new `setVariantUntracked` intent. No database. `isMonitored` (`app/domain/tracking.ts`: has targets and is not switched off) replaced `hasTargets` in the alert, count and transfer code.

**Checklist:** on Inventory, tick Untracked on a variant: it disappears, the filter label counts it, and it is gone from the low banner and from Suggest transfers. Turn on **Show untracked variants**: it returns dimmed with the box ticked. Untick it: it is back as before, with its targets. Reload: the choices stay.

### Test additions

Human test checklist step 6 changes: quantities are whole packs of each variant's group size (default 1), a line that was rounded up says so, and after creating a draft the **Open draft** link opens it in Shopify. New steps: on **Settings**, make a pack size group (for example 100), add the minis to it with **Add products**, save, reload (the group and the variant names stay) and see the suggestions change; try 0 or 2.5 (a message, nothing saved), and add a variant that is already in another group (it moves).

### Change 4: setup guide, and no alerts until it is finished (built 2026-11-27, merged in PR #31, live in production 2026-12-07)

A four-step **Setup guide** on the Inventory homepage (products, targets, optional transfers, **Turn on alerts**), built to Shopify's setup guide pattern. Until alerts are turned on, nothing alerts: no sidebar count (it reads `Inventory (setup)`), red banner, Low or Over max marks, Low only filter, Suggest transfers or nudges, and the table is hidden until a product is flagged. Stored as `$app:inventory/setup`; a store already in use is set up automatically (decided once at the first look). **Settings > Setup guide** restarts it. Settings > **Setup guide and reset** also has **Reset all settings** (behind a confirmation) to start over as a new install. Plan, as-built notes and the human checklist: [`inventory_onboarding_plan.md`](inventory_onboarding_plan.md).

### Change 5: Predictive Inventory (built 2026-11-29, rule revised the same day; merged in PR #32, live in production 2026-12-07)

Plan, decisions and the data spike: [`predictive_inventory.md`](predictive_inventory.md). A retail location must be stocked **between its minimum and maximum on the restock day (Friday by default)**. Where Predictive Inventory is switched on for a location, a suggested transfer includes an item that is **below its minimum now, or expected to be below it by the restock day** because of sales, and aims for the maximum on that day.

- **Rule:** `expected = ceil(weeklyAverage * days / 7 * safetyFactor)`, where `days` is the days from today to the next restock day in the **store's time zone** (on the restock day itself, 7: a draft made today cannot arrive for today). Included when `have < minimum` or `have - expected < minimum` (`have` = available + incoming + open drafts). The quantity aims for `maximum + expected` on arrival, so it sells down to the maximum by the restock day, but the shelf is **never put more than one pack above the maximum** (`maximum + pack size`). Rounded down to whole packs; if that leaves the restock day below the minimum, one more pack is added when the ceiling allows, otherwise the line says it will still be below the minimum on that day. Sources keep their surplus rule. Sales are spread evenly across the week (no weekend pattern yet).
- **Weekly average:** units sold over the last `lookbackWeeks` weeks divided by those weeks (or the weeks the variant has existed, if fewer; fewer than `minHistoryWeeks` means no forecast for it).
- **Sales:** fulfilled orders (successful fulfillments, not cancelled), credited to the location they shipped from, minus returns restocked there. Needs the **`read_orders`** scope (about 60 days of orders). Nothing is stored.
- **Only read when asked:** reading orders is the expensive part, so the Inventory page does **not** read sales when it loads. Opening **Suggest transfers** (or creating drafts) reads them once and keeps them until **Refresh**. The button count and the badges use current stock only; the list in the modal can grow once the forecast arrives, and says how many items were added. If orders cannot be read, or the read has to stop early (time limit, safety ceiling, or Shopify throttling that does not clear), the modal says so and falls back to the plain minimum and maximum rule.
- **Settings:** the Inventory section holds Tracked products, Transfer sources, Pack Size, **Predictive Inventory** (a switch per destination location, **restock day** Friday, lookback weeks 4, safety factor 1.0, minimum history 2 weeks) and Setup guide and reset. Saved in the `$app:inventory/predictive` app metafield. Reset all settings turns it off and restores the defaults. The first version's cover weeks and cap tunables are gone (the one-pack ceiling replaces the cap); old saved values are ignored.
- **Suggested transfers wording:** "expected to be below the minimum by Friday: about N sold by then" for items that are not low yet, "will still be below the minimum on Friday" when the ceiling or a source stops it reaching it.
- **Not read by the low badge or setup:** those never read sales.
- **Review fixes (2026-11-29):** orders are read newest first (so a read that stops early keeps the most recent); only `RETURN` and `LEGACY_RESTOCK` refund lines subtract from sales (a `CANCEL` line is an item that never shipped); a variant younger than the lookback is averaged over its exact age; creating drafts says in its answer when sales could not be read; items already at the one-pack ceiling that are still expected to run short are listed ("Consider a higher maximum or smaller packs"); a Refresh while the forecast is loading discards the old answer. **Known limits (accepted):** sales are windowed by order creation date but counted when fulfilled (an order created before the window and shipped inside it is missed); **a single fulfillment or refund with more than 50 line items is cut at 50 with no warning on screen**, so a very large order undercounts those variants; the 1,000-order read limit was removed on 2026-12-10 (the whole window is read; see the Order read item). Full list in the "Known limitations" section of `predictive_inventory.md`.
- **Stocked check (2026-11-29):** a variant is added to a transfer only if Shopify has a stock record for it at the destination (a stocked level of 0 is fine). Variants with a target there but no record are left off and listed in a "not stocked at X" badge whose tooltip names them ("Stock them there in Shopify first"). Found on the dev store: a draft to the Market Store had included variants it does not stock.
- **Urgency order (2026-11-29):** when sources are shared, destinations already below their minimum are served before destinations only expected to run short, so a forecast cannot take stock from a location that is out now.
- **Badges and tooltips:** the modal no longer stacks banners and parentheses. Colored badges carry the short message and a hover tooltip the detail: *Simulated sales* / *Forecast limited* (the note), *N added by the Friday forecast*, *N not stocked at X*, per line *Low by Friday*, *Short on Friday* and *Rounded up*, and *At the ceiling* for items held back. Built with `s-badge` inside `s-text interestFor` plus `s-tooltip` (`Tip`).
- **Warehouse overstock:** the Warehouse holds overstock, so it often lacks many products; that is expected, and the Factory then supplies them in the source order.
- **Settings loads lazily:** the Settings page no longer reads every tracked product on each visit; the Tracked products and Simulate sales cards load them the first time they are opened (`loadTracked`).
- **Dev store note:** variants are judged by their Shopify creation date, so the dev store's imported products (2026-11-24) get no forecast until they are old enough for the minimum history (use Simulate sales to try it now).
- **Release (2026-12-07):** `read_orders` is now in both `shopify.app.toml` and `shopify.app.chocotrack-production.toml`. It was released with `shopify app deploy --config chocotrack-production` and approved by the store in the admin; Predictive Inventory then worked in production (owner-confirmed). A store that has not approved the permission still sees the "could not read sales" note when the switch is on.
- **Production browser run (2026-12-07):** `APP_HANDLE=chocotrack-production npm run test:e2e` passed 27 of 28. The failure, "lists products from every category by title, and Show more reaches the rest", is a race in the test: it clicks Add products right after opening the Tracked products card, before the page has finished loading, so the click does nothing and the modal says "No products found." With a few seconds' wait the modal lists products and the search endpoint returns them. Fix pending: make the test wait for the page (or retry the click). The Predictive Inventory settings test passes.

### Change 6: Inventory page for looking, Settings for editing (built 2026-11-29, merged in PR #32, live in production 2026-12-07)

How the store views restocks: the home page is for reading, the Settings page is for changing what is tracked.

- **Inventory (home):** the tracked variants with search, the location checkboxes (columns), Low only, Suggest transfers and Refresh. It is read-only: no Add products, no Edit targets, no Untracked switch, no min/max fields, and no "show variants without targets / untracked" checkboxes. It lists only variants that are tracked and have targets.
- **Settings > Inventory > Tracked products** (new first card): Add products, a search, and every variant of every tracked product with min/max fields per location, a Save per row, and the **Untracked** switch (shown only here). It also lists variants with no targets and untracked variants (dimmed), so they can be fixed or switched back on. Each row saves on its own; there is no "Done editing" prompt any more.
- **Pointers to Settings:** the setup guide's product and target steps, the "no targets yet" banner and the empty state all link to Settings.
- **Removed:** the unsaved-rows prompt (`unsavedRows`), the home page's `collections` read, and the `showUntargeted`/`showUntracked` state there.

### Simulated sales (dev app only, 2026-11-29)

To try Predictive Inventory without sales history: `./start.sh` sets `SIMULATE_SALES=1`, which adds a **Simulate sales** card to Settings. Switched on, it replaces the order read with made-up sales: each week a product sells its rate (0, 15, 50 or 90%, per product, with a default) times each location's maximum. The usual forecast, Suggest transfers and the "raised for expected sales" wording then run on that, with a note saying the sales are simulated. It also ignores how new a variant is. The production stack never sets the variable, so there the card is not shown and the server refuses to save or use a simulation. It writes nothing to orders. The result depends on the weekday you test on (days to the restock day), and nothing is sent more than one pack above the maximum.

### Settings page layout

Every section on Settings is folded behind a disclosure triangle and starts closed: **Sampler Kits** (all kits together, one triangle), **Transfer sources** and **Pack Size**. Kit size is now a typed number (1 to 48) on each kit and in Create kit (`CollapsibleSection`, built on the browser's details/summary because Polaris has no accordion). Contents stay loaded while folded, so unsaved edits survive. Checklist: open and close each card; edit a field, fold the card, reopen it and the edit is still there.

### Risks

- The admin URL shape for a transfer (verify once).
- A variant whose name is not "Mini" but is sold in boxes of 100 needs its own override (the card adds them by name).
- Rounding up can put a destination above its maximum; this is deliberate and flagged on the line.
- Overrides match the variant name only, so renaming a variant in Shopify silently moves it back to the default.

### Change 7: pinned headers, and a Total column (built 2026-12-08, waiting for review; store-team feedback)

- **Headers stay put:** the location headers stayed at the top of the table only on paper (the table's wrapper scrolled sideways only, so the sticky header had nothing to stick to). The table now scrolls inside its own box (about the window height, at least 360px) and scrolls both ways inside it, so the headers stay at the top and **Product** stays at the left.
- **Total column:** a new, very narrow column right after Product shows the units available in **all** locations, including locations hidden with the checkboxes (so it does not change when columns are hidden). It is plain available stock (no incoming figure, no low mark) and is pinned like Product. Product is a fixed 220px and Total 56px so the pinned offsets are exact.
- **Group headings** (a product with several variants) span all columns and their text stays visible while scrolling across.
- **Both tables:** the Inventory page and Settings > Tracked products share `InventoryTable`, so both get it.
- **Accessibility:** the scrolling box is a labelled, keyboard-focusable region, and focus scrolling leaves room for the pinned columns.
- **Tests:** `total` per row in `reportRows` (unit), render tests for the column and the heading span, and four browser tests ("Inventory table: pinned header, Product and Total": header stays at the top, Product and Total stay at the left at 220px and 56px, the total sums every location and ignores hidden ones, the Settings table pins the same way) pass on the dev app. In the same run, "lists products from every category by title" (Add products modal) failed; it fails the same way without this change, so it is not caused by it.

### Change 8: Predict Sales button (built 2026-12-10, waiting for review and a dev-app browser test)

Plan and decisions: [`predict_sales_button.md`](predict_sales_button.md). A **Predict Sales** button in the Inventory page's top row (after Refresh) reads recent sales and shows the **average units sold a week, in all locations**, as a small `≈12/wk` line under each variant's **Total** count.

- **Rule:** sales over the Predictive **Lookback weeks** setting (default 4), added across every location (like Total, so it ignores the location checkboxes), divided by those weeks, or by the variant's exact age if it is younger. Under **Minimum history** (default 2 weeks) shows `-`. `<1/wk` for tiny values, `0/wk` for none. Works with Predictive Inventory switched off.
- **When it reads:** only when pressed (an orders read is the expensive part), behind a "working" dialog that closes itself. The numbers stay until **Refresh**, which clears them. It is its own request (`loadWeeklySales`), separate from Suggest transfers.
- **Failures:** if orders cannot be read (for example `read_orders` is not approved yet on production) a warning banner says so and the table is unchanged. A read that Shopify slowed, a read that stopped early, or simulated sales (dev app) show an info banner.
- **Layout:** the Total column is 72px wide now (was 56px) so the line fits; Product stays 220px.
- **Per location (2026-12-24, [`predict_sales_per_location.md`](predict_sales_per_location.md)):** each location cell also shows that location's average, to the right of the in-stock count, in the same small light text (`.inv-weekly`). Same single orders read; the per-item figure is these numbers added up. `0/wk` when a location sold nothing, `-` when the item has too little history; hidden columns show nothing; not shown while editing targets.
- **Same limits as Predictive Inventory** (see `predictive_inventory.md`, Known limitations). A read that stops early is averaged over the days it covered, and only shipped or partly shipped orders are read.

## Future development (planned, not started)

### Inventory history graphs (requested by the store team, 2026-11-27)

**Not built; implementation has not begun.** A page that graphs inventory levels over the last **30, 60 or 90 days** for an **arbitrary set of products**, at **each location**.

**What the store team asked for**
- Pick any set of products (not only tracked ones), choose 30 / 60 / 90 days, and see the stock level over time at every location.

**Proposed shape (to confirm with the store team)**
- A new **History** page (sidebar link), with a product picker (the same search as **Add products**, by name, SKU, barcode or collection), a 30 / 60 / 90 day switch, and one chart per location with a line per selected product. Where one product is selected, its minimum and maximum for that location are drawn as reference lines.
- Measure: **available**, to match the Inventory report. Possibly an **on hand** toggle.
- Charts follow the `dataviz` skill (accessible colors, light and dark, a table fallback). Location choice is remembered per browser, like the Inventory columns.

**The hard part is the data, not the chart.** The app keeps no business records, and I have not verified that Shopify's Admin API exposes daily quantity history. Two routes, to be settled in a short spike before any build:
1. **Read history from Shopify** (inventory adjustment history, or ShopifyQL if it offers a quantity-over-time dataset). Nothing to store, and the past 90 days exist on day one. Needs confirming that it is complete (sales, transfers, adjustments, receipts) and what scopes it needs.
2. **Record our own daily snapshots** with a scheduled job on the Droplet. This needs a data store, which breaks the "Shopify only, no app database" decision, and there would be **no history until about 90 days after it starts**. Needs an explicit decision.

**Open questions**
- [ ] Is one chart per location (a line per product) or one chart per product (a line per location) easier to read for the store team? Maybe both, with a switch.
- [ ] How many products at once (5? 20?) before the chart is unreadable?
- [ ] Should minimum and maximum be drawn on multi-product charts?
- [ ] If only snapshots are possible, is a graph that fills in over 90 days acceptable?

**Phases when it is scheduled:** H0 spike on the data source; H1 pure series and range helpers (tested first); H2 the data read or snapshot job; H3 page and charts; H4 browser test, docs, review.

## Later

Email or Slack alerts from a scheduled job, a history of counts and trends (see the graphs item above), auto-marking transfers ready, reorder suggestions for supplier purchase orders.
