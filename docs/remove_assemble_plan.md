# Plan: remove Assemble, Disassemble and the Sampler Kits settings section

Status: **done: PR #54 merged and deployed 2026-12-23 (commit `6f20e26`, healthy); browser tests 18 of 18 on the dev app and on production, no browser errors.** The mockup was removed separately in #53. Notes on how the work differed from the plan are at the end.

## Goal

Take out the physical-kit feature: the **Assemble** and **Disassemble** pages, the nav links, the `Sampler Kits` section on Settings, and the code that only they use. **Inventory** (alerts, targets, transfers, Pack Size groups, Predictive Inventory, setup guide) stays exactly as it is.

## Ground rules (from the memory notes and status docs)

- One PR, opened by me; the owner reviews and merges (`main` has a review ruleset). I do not merge or deploy.
- Production never gets untested code: test on the **dev app** (`shopify app dev --config shopify.app.toml`, never without `--config`), then the owner deploys with `deploy/local-deploy.sh`, then I run the browser tests against production.
- TDD does not fit a removal, but the existing suite is the safety net: typecheck, lint, unit tests (80% gate) and build must pass after every step, and the browser suite must pass on the dev app.

## Decisions (made by the owner, 2026-12-23)

1. **`mockup/` is deleted** (about 75 tracked files, in its own commit so it reviews separately). Also remove its row from the README table, the `cd mockup && docker compose ...` line, and any mention in `docs/` that points at it (`sampler_builder.md` Phase 0 stays as history, with a note that the folder was removed).
2. **Existing kit data in Shopify is left alone**: the `choco-track-kit` tag and the `choco_track.kit_size` and `choco_track.category` variant metafields stay on products in the dev and live stores, and no cleanup job is written. **Nothing creates them in new stores.** Checked in the code: the only kit writer is `shopify/kits.ts` (`metafieldsSet` when a kit is created or linked), which step 2 deletes; the only metafield *definition* the app creates is the `tracked` product flag (`ensureFlagDefinition`), which stays. The River Sea importer's `--kits` path is removed in step 4. Step 7 re-checks with a grep that no `kit_size`, `category` or `choco-track-kit` write remains.
3. **Scopes stay as they are** (`write_inventory` included). Add a note to the status doc (`sampler_builder.md`, session handoff) that `write_inventory` was only needed for assemble/disassemble (`inventoryAdjustQuantities`) and can be removed the next time the scopes have to change for another reason, since a scope change needs the production app re-released and re-approved. Before writing that note, grep to confirm nothing else uses it (transfers use `write_inventory_transfers`).
4. **`/app/assemble` and `/app/disassemble` are simply removed and return 404.**
5. **Docs and tests are updated in the same PR** (steps 5 and 6). **Added later the same day:** `StoreTasks.pdf` is left as it is (that work is complete) and `docs/inventory_onboarding_plan.md` is left as it is (both will be rewritten in a different format soon), so none of the store-team document changes described in step 6 are made.

## Step 0 - Baseline

Branch `chore/remove-assemble-disassemble` from `main`. Run from `choco-track/`: typecheck, lint, `npm test` (coverage), build. Record the unit test count and coverage so the end state can be compared. Run the dev-app browser suite once (35 tests at the last run) so any later failure is known to be new.

## Step 1 - Remove the pages and navigation

- Delete `app/routes/app.assemble.tsx`, `app/routes/app.disassemble.tsx`, `app/routes/app.api.run.tsx`.
- `app/routes/app.tsx`: remove the two `<s-link>` entries (Assemble, Disassemble). Nav becomes Inventory and Settings.
- Delete the run flow, which only these routes use: `components/KitRunView.tsx`, `runModes.ts` (+ test), `PickListSheet.tsx`, `BoxPreview.tsx`, `BoxGrid.tsx`, `MixSummary.tsx`, `FlavorPicker.tsx`, `ResultBanner.tsx`; `lib/handleRun.ts`, `lib/submitInput.ts` (+ tests); `shopify/submit.ts` (+ test); `domain/apply.ts`, `domain/pickList.ts`, `domain/box.ts`, `domain/validate.ts`, `domain/search.ts` (+ tests).
- `root.tsx`: remove the `#print-root` print CSS if nothing else prints (check first).
- Before deleting each file, `grep` its exports to confirm no Inventory code imports it. `hooks/useVariantSearch.ts`, `app.api.search.tsx` and `lib/searchParams.ts` are **kept**: the Pack Size group picker uses them.

## Step 2 - Remove the Sampler Kits settings section

- `components/KitSettingsView.tsx`: remove the `Sampler Kits` `CollapsibleSection`, the Create/Link modals, their `creating`/`linking` state and effect. What remains is the Inventory settings plus the success banner, so rename the component (for example `SettingsView`) and update `routes/app.settings.tsx` and the tests that import it. Heading stays `ChocoTrack Settings`.
- Delete `KitSettingsCard.tsx`, `CreateKitModal.tsx`, `LinkKitModal.tsx`, `KitFields.tsx`, `CategorySelect.tsx` (only kit modals use it; confirm), `routes/app.api.kit-settings.tsx`, `lib/handleKitSettings.ts`, `lib/newKitInput.ts`, `lib/linkKitInput.ts`, `lib/kitUpdateInput.ts`, `lib/guessKitSize.ts`, `domain/kitSize.ts`, `shopify/kits.ts` (+ tests).
- `hooks/useSettingsAction.ts` posts to `/app/api/kit-settings`; check whether the Inventory settings cards use it. If only the kit cards do, delete it; if not, repoint it.
- Settings loader: `loadWorkspace` returns `kits` and `stock`. Settings still needs `locations` and `collections`, so shrink `shopify/workspace.ts` to those two and drop `listKits`. This also removes one products query from every Settings load.

## Step 3 - Remove the kit parts of shared code

- `shopify/catalog.ts`: remove `KIT_SIZE_METAFIELD`, `CATEGORY_METAFIELD`, `KIT_TAG`, `KIT_VARIANT_FIELDS` kit-size fields, `listKits`, the `kitSize` mapping and `categoryId`. Keep `DISPLAY_NAME_METAFIELD`, `variantNames`, `searchVariants`, `listCollections`, `getVariants` (used by Inventory and variant labels). Check `getVariants` still has a caller; if not, remove it.
- `domain/types.ts`: drop `kitSize`, `categoryId`, `isKit`, `KitSize`. Check `Variant` users in Inventory are unaffected.
- `lib/preferences.ts`: drop `kitId`, `collectionForKit` and the kit part of the defaults; keep `locationId` and `collectionId` if Inventory uses them. Browser storage already holds old `kitId` values; make the reader ignore unknown fields (it should already, verify with a test).
- `shopify/resetSettings.ts`: comment mentions kits being kept; update the wording. Confirm Reset all settings never touched kit metafields (it should not).
- `domain/fixtures.ts`: remove `kit6`/`kit12` and any test that only used them.
- `shopify/live.smoke.ts` (opt-in live test): remove the kit list and the assemble/disassemble round trip; keep whatever checks Inventory reads.

## Step 4 - River Sea importer

`scripts/import-river-sea.mjs` has a `--kits` flag and `lib/riverSeaKits.ts` (+ test) that marks the kit variants; `riverSeaProductSet.ts` has `kitSizeFor`. Remove the flag, `riverSeaKits.ts` and the `kitSizeFor` hook, and drop `KIT_*` imports. Update `README.md` lines that show `--kits`. The importer only runs against development stores, so there is no production effect.

## Step 5 - Browser tests (`e2e/sampler.e2e.mjs`)

- Delete the describes that exercise Assemble/Disassemble, the round-trip stock test, the kit settings and categories tests, the kit creation and link tests, and the error cases that open those pages (dropped connection, unstocked location, oversize run).
- Remove the helpers only they use (`kitSize`, `chooseCollection`, the `assemble`/`disassemble` branch in `open`, the `Sampler Kits` details opener, the `READY` entry that waits for `s-select[label="Category"]`; Settings should wait on a selector from the Inventory section instead).
- Keep every Inventory, Pack Size, Predictive and setup-guide test; re-check the "no JavaScript errors" guard still runs on those pages.
- Update `e2e/README.md` ("net-zero on stock (assemble, then disassemble)" no longer applies; the suite no longer changes stock). Consider renaming the file from `sampler.e2e.mjs`; this touches `package.json` and the docs, so only do it if the owner wants it.

## Step 6 - Documentation and store team documentation

- `README.md`: change the description (Sampler Builder bullet, screens paragraph, `test:live` line, the `--kits` importer lines).
- `docs/sampler_builder.md`: add a dated note at the top of "Session handoff" saying Assemble, Disassemble and Sampler Kits were removed (PR number), and mark phases 4, 4b, 4c, 5 and the kit decisions as historical. Do not rewrite history. The file is long (278 lines), so keep the edit to the status section and the phase table.
- `docs/inventory_tracker.md` (screens list, checklist item 9 "Check the sampler screens"), `docs/river_sea_refactor_plan.md` (kit steps), `docs/predictive_inventory.md` (the "Kits" out-of-scope line becomes moot) and `choco-track/CHANGELOG.md`: short notes.
- **Store team documentation.** `StoreTasks.pdf` (`/Users/tigfox/Documents/River Sea/`, outside the repo; I could not read it with the tools on hand, so I will read it with the PDF skill first) lists "tracking for 4 sampler products": remove that item, and anything that mentions assembling, kits or the sampler collection. Because it is a PDF, I will produce a revised copy next to it (not overwrite) for the owner to send. In the repo, the human checklist in `docs/inventory_onboarding_plan.md` and checklist item 9 in `docs/inventory_tracker.md` ("Check the sampler screens") are rewritten for Inventory and Settings only. The in-app setup guide has no kit text (checked), so no app change there. Tell the store team the app now has two screens, Inventory and Settings, and that sampler stock is counted in Shopify as usual.
- `mockup/` removal: see decision 1.
- Memory notes after merge: update `river-sea-live-store-handoff` (the plan to do a "careful first assemble/disassemble on real stock" and the `StoreTasks.pdf` item about tracking 4 sampler products are no longer needed) and `chocotrack-release-workflow` (the e2e suite is no longer net-zero-on-stock).

## Step 7 - Verify

1. Typecheck, lint, unit tests with coverage (stay at or above 80%; the count will fall because whole test files go), build.
2. `grep -rniE "assembl|sampler|kit"` over `app`, `scripts`, `e2e` and the docs, and read each remaining hit. Expected survivors: the product name `Sampler Builder` in historical docs, and "mini bar" wording.
3. Dev app: `./start.sh` (needs the secure-login step in a real terminal, and the app was renamed `ChocoTrack Development`, so check `start.sh` still finds it). Click through Inventory, Settings (every card opens and saves), the setup guide, Reset all settings. Confirm the sidebar shows only Inventory and Settings.
4. Browser suite against the dev app; all remaining tests must pass.
5. Code-review pass on the diff (deleted code is easy to over-delete: look for anything Inventory imported through a barrel or dynamic path).
6. Open the PR with a test plan; stop. After the owner merges and says to deploy: `local-deploy.sh`, `/healthz`, then production browser tests with `APP_HANDLE=chocotrack-production npm run test:e2e`.

## Commit order (one PR)

1. `chore: remove the frozen mockup` (decision 1).
2. `refactor: remove Assemble and Disassemble pages` (steps 1, 5 part).
3. `refactor: remove the Sampler Kits settings section and kit code` (steps 2, 3, 4).
4. `test: trim the browser suite and unit tests` (step 5) if not already folded into the commits above, so that every commit builds and passes.
5. `docs: update status docs, README and store team documentation` (step 6).

## Risks

| Risk | Mitigation |
|---|---|
| Deleting a file Inventory quietly uses (search, collections, `variantNames`) | Keep the named shared pieces in step 1 and 3; typecheck and the full unit and browser suites after each step |
| Stale browser storage with `kitId` | Reader ignores unknown fields; covered by a test |
| Pages bookmarked or open in a staff member's tab 404 after deploy | Decision 4; low impact because the app is embedded |
| `write_inventory` scope no longer used by the app but still requested | Intentional (decision 3); noted in the status doc |
| Removed feature was the original purpose of the app, and the live-store plan (first assemble on real stock) mentions it | Confirm with the owner that this is a product decision, not just a hiding of the pages, before step 1 |

## Rough size

About 45 source and test files deleted, about 12 edited, one e2e file cut by roughly half. Unit test count drops by a few hundred; coverage should stay high because the remaining code was already well covered.

## As built (differences from the plan)

- `workspace.ts` now returns only locations and collections; the Settings page lost one products query.
- `preferences.ts` was cut down to the one setting still used (hidden Inventory columns); older saved fields (`locationId`, `kitId`, `collectionId`) are ignored and dropped at the next write (tested).
- Dead after the removal and deleted too: `shopify/inventory.ts` (stock read, activate, adjust, stale-stock guard), `domain/stock.ts`, `domain/counts.ts`, `domain/fixtures.ts`, `useSettingsAction`, `getVariants` and the print CSS in `root.tsx`. `friendlyMessage` still has the stale-stock wording in `errors.ts` (unused, harmless; left to keep this change to the feature).
- `Settings` kept its component under a new name, `SettingsView`.
- The browser suite lost every Assemble, Disassemble, kit and dropped-connection test, and gained one navigation test (Inventory and Settings only; no kit controls on Settings). It has **not** been run: it needs the dev app and the signed-in Chrome (see Step 7).
- Docs updated: README, `sampler_builder.md` (removal note with the scope note), `inventory_tracker.md`, `river_sea_refactor_plan.md`, `predictive_inventory.md`, `e2e/README.md`, `CHANGELOG.md`. Not touched, by request: `StoreTasks.pdf`, `inventory_onboarding_plan.md`.
