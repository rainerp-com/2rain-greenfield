# UI-POLISH-1 — every List, record, form, Today and Customize screen fits, folds and lines up

Status: BUILT
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48507691621

Tier: not Critical (web renderers, stylesheet, tests; no migration, no posting, no grant). Base `origin/main` `506750fd6`; branch `packet/UI-POLISH-1`. Owner ask 2026-12-10 (screenshots of the order-entry fixture): fix eight things and "make sure fields are aligned everywhere". Colours and fonts unchanged (`design-tokens.ts` untouched). Every fix is in a shared renderer, so a Customize-built record type gets it too. Stops: none.

## Claims
1. A List fits at 1360: a row action that only repeats the title link (a declared "View") is not rendered; the Actions column shows only when a row on the page has an action of its own; a wider table scrolls inside its card with an edge shadow, never clipped (`component-registry.ts` `renderDeclaredList`, `ledger-styles.ts`).
2. Rows are one line: dates nowrap ("Sep 13, 2026"), tighter cell padding, a 24px desktop row selector (44px on a phone); the 12-order List shows all 12 rows at 1360x860 (about 13.5 rows fit).
3. On a phone the List's search, filters, sort, Apply and Export fold behind one "Filter" disclosure beside the count, ahead of the records, with a count of active narrowings; the list title and its buttons share one line. On a wide screen the disclosure is transparent (one control row ending in Export).
4. Record summary blocks (header facts and Details) keep empty and zero figures ("—", "0", "0.00 USD") as quiet fields behind "Show all fields (n more)" — CSS `:has`, so it works with scripts off. A field declared `showWhenEmpty` stays shown (`surface-composition.ts` `isQuietFigure`, `showAllFields`).
5. A date-time a document editor declares `dateOnly`, or a List shows as `format: 'date'`, reads as the date alone on every page; a real date-time keeps its clock and "UTC" (`field-value-format.ts` `isDateOnlyField`).
6. Sidebar area groups collapse on a wide screen (chevron, row edge or keyboard; a pointer on the group's name does not fold it) and remember which were closed, per principal, in this browser (the pinned client script; the group holding the current page always opens); without the script every group stays open. Work counters stay at the top.
7. Today is never blank: when no queue has work waiting, under its queues "Recent documents" (newest by each tile List's own date order) and "Due this week" (each tile's open-work view, by its due date, next seven days), read through the tiles' own List queries after the same eligibility check their counts make — no new read (`surface-launcher.ts` `launcherDigest`).
8. The top-bar search shows a short hint ("Find by number or code") when the declared scan label is longer than 32 characters; the label stays its accessible name.
9. Alignment: filter-row controls share one height and centre line (a filter's label sits beside its select); numeric columns and headers right-aligned in tabular figures; status pills centred on the row; every field grid uses one type scale and subgrid rows, so values share a top even when a label wraps; heading and filter-row buttons stretch to one height.
10. `apps/web/test/browser/ui-alignment.spec.ts` measures, on the order-entry fixture (List, record with all fields shown, new-order form, Today) and `/?customize`, at 1360x860 and 390x844: controls sharing a line share top and bottom within 1px; numeric header and figure ink right edges within 1px and tabular; pills on the row centre; field-grid label lefts per column and label/value tops per row; required marks on their label's line; one heading inset for every card; on a phone, Filter precedes the records and hides the search until opened.

## Decisions
- "Recently changed" is named **Recent documents**: no read the web layer has carries a change time; it lists the newest documents by each List's declared date. A true change feed needs an activity read (filed).
- The client script now loads on pages with collapsible groups (it was Task/editor pages only); its CSP hash is still the one pinned value. The per-person key is the principal the account diagnostics already print, so page HTML stays deterministic.
- A list column with `format: 'date'` is treated as the app's own date-only signal (Requested date has no editor `dateOnly` but is a date everywhere else).
- Today reads its digest only when every queue counts zero, so a busy Today costs what it did (SPEED-1 page budget unchanged).
- A withheld relation fact ("—") is quiet too; it is one click away under "Show all fields".
- No compiled release, language or token change; status colours unchanged.

## Test changes (each intended)
- `test/integration/surface-data-binding.test.ts`, `test/postgres/order-lists.test.ts`, `test/postgres/order-lists-supply.test.ts`: rows whose action was a repeated View now have none (`null`, empty Actions cell); two fact regexes accept `data-field-quiet`.
- `test/fixtures/section-blocks-s1/golden-renders.json` regenerated (`SECTION_BLOCKS_GOLDEN_WRITE=1`): stylesheet hash, `data-nav-memory`, shorter hint, PO order date without ", 9:30 AM UTC", quiet facts with "Show all fields (2 more)", the client script on pages with groups.
- `look.composed-application.spec.ts`: on a phone the "search and first column" check reads the count row when the search box is folded.
- `order-lists.spec.ts`, `order-lists-supply.spec.ts`: the number link opens the order and no View link exists; `surface-grammar.spec.ts`: at 1280 the six destinations show without clicking More (groups open); `test/postgres/order-pages.test.ts`: fact regex accepts `data-field-quiet`.
- CI round 1 (run 48473153795, red): fixed the above plus the SURF001 seam scan reading `[data-surface-archetype=list]` in the stylesheet as markup (now `~=`).
- CI round 2 (run 48490590380, red: inventory stock counts): the equal-height rule stretched an open record overflow so its technical details covered Edit; now limited to heading and filter-row buttons.

## Gates
- Full CI: line 4 (round 3, `8366248d8`), `gh run view 48507691621 --json conclusion` = success.
- Control: the alignment spec run against `origin/main` (its own install, same fixture) fails as the owner saw — the labelled Currency select 10.3px below search, sort and Apply at 1360 and at 390, and phone record values off a shared top; plus no Filter disclosure on a phone. On this branch it passes.
- Local (Node 22.23.5, PostgreSQL 16 via a docker shim): typecheck, `tsc -p tsconfig.build.json`, eslint, prettier clean; `test:unit` 1387/1388 (the one red is the tree-frozen control on an uncommitted tree); `test:contracts` 52/52; `test:integration` 443/446 — the 3 reds (`billing-booking-possession` review digest, two `billing-rules` review digests) fail identically on `origin/main` locally and touch no web code; `order-lists` and `order-lists-supply` Postgres files 2/2.

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx test/helpers/order-entry-fixture.ts --serve --distributor --order-volume=12` and open the printed URL.
2. At 1360 wide: the Sales orders List fits with no clipped column and no View buttons; Currency, sort and Apply sit on one line with Export at its end.
3. At 390 wide: records start under one line holding the count and "Filter"; choose a currency in Filter, Apply — the summary reads "Filter 1".
4. Open SO-000012: Order date and Requested date show no clock; Salesperson, Payment terms and Total 0.00 wait under "Show all fields (3 more)".
5. Collapse "Stock" in the sidebar, reload: it stays collapsed. Open Today: Recent documents lists the newest orders.
6. `UI_ALIGNMENT_URL=<printed URL> npx playwright test --config apps/web/playwright.config.ts ui-alignment` → 1 passed.

Before/after (1360x860 and 390x844), `docs/execution/evidence/UI-POLISH-1/`:
List [before](../evidence/UI-POLISH-1/before-list-desktop.png) / [after](../evidence/UI-POLISH-1/after-list-desktop.png), phone [before](../evidence/UI-POLISH-1/before-list-phone.png) / [after](../evidence/UI-POLISH-1/after-list-phone.png);
record [before](../evidence/UI-POLISH-1/before-record-desktop.png) / [after](../evidence/UI-POLISH-1/after-record-desktop.png), phone [before](../evidence/UI-POLISH-1/before-record-phone.png) / [after](../evidence/UI-POLISH-1/after-record-phone.png);
new order [before](../evidence/UI-POLISH-1/before-new-order-desktop.png) / [after](../evidence/UI-POLISH-1/after-new-order-desktop.png), phone [before](../evidence/UI-POLISH-1/before-new-order-phone.png) / [after](../evidence/UI-POLISH-1/after-new-order-phone.png);
Today [before](../evidence/UI-POLISH-1/before-today-desktop.png) / [after](../evidence/UI-POLISH-1/after-today-desktop.png), phone [before](../evidence/UI-POLISH-1/before-today-phone.png) / [after](../evidence/UI-POLISH-1/after-today-phone.png).

## Filed
- Today's "Recently changed" as a true change feed needs an activity (change-document) read for the web layer.
- `billing-booking-possession` and `billing-rules` review digests fail locally on `origin/main` under Node 22.23.5 (CI pins 22.22.2).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"UI-POLISH-1","base":"506750fd6cedcc70ecb109ed580564d5a7d63ce3","head":"8366248d804c643a9b068e7ecf5ea02694e63fa2","changedPaths":["apps/web/src/component-registry.ts","apps/web/src/field-value-format.ts","apps/web/src/ledger-styles.ts","apps/web/src/surface-client.ts","apps/web/src/surface-composition.ts","apps/web/src/surface-launcher.ts","apps/web/src/surface-runtime.ts","apps/web/test/browser/look.composed-application.spec.ts","apps/web/test/browser/order-lists-supply.spec.ts","apps/web/test/browser/order-lists.spec.ts","apps/web/test/browser/surface-grammar.spec.ts","apps/web/test/browser/ui-alignment.spec.ts","test/fixtures/section-blocks-s1/golden-renders.json","test/integration/surface-data-binding.test.ts","test/postgres/order-lists-supply.test.ts","test/postgres/order-lists.test.ts","test/postgres/order-pages.test.ts"],"symbols":[{"path":"apps/web/src/surface-composition.ts","name":"isQuietFigure"},{"path":"apps/web/src/surface-composition.ts","name":"showAllFields"},{"path":"apps/web/src/field-value-format.ts","name":"isDateOnlyField"},{"path":"apps/web/src/surface-launcher.ts","name":"launcherDigest"},{"path":"apps/web/src/surface-launcher.ts","name":"renderLauncherDigest"},{"path":"apps/web/src/surface-runtime.ts","name":"shellSearchHint"},{"path":"apps/web/src/component-registry.ts","name":"listExportControl"}]}
```
