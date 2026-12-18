# CUSTOM-RESERVATION-SOURCE-1 — Any owner-built document with item, quantity and location lines can hold stock at the step its owner chooses

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
Branch `packet/CUSTOM-RESERVATION-SOURCE-1` from `claude/batch-240` at `3071170a5`. **Critical paths touched (integrator: read first):** `inventory-posting-service.ts` (§4 pathspec: hold relief inside the document posting, its read-back verifier and registration), plus `fulfillment-lifecycle.ts`, `fulfillment.ts` and the generic write path in `module-runtime-interpreter.ts`; the supplied sales definition's storage changes (`reservation_order_line` optional, two hold columns). No migration, permission or grant; no GRANT/RLS SQL.
CI tier: pending full
## Before (what existed, what was missing, the slice)
- Exists: "Lines take stock" (`declareLineStock` → `lineStock/v1`) on any company-owned record with Item/quantity/Location lines; reservations were supplied rows tied to a sales order line. Slice: an optional `hold` on the same change and binding; a hold IS the supplied reservation row plus its coverage row, so every reservation-counting check counts it. Reader rung `LINE_STOCK_HOLD_OPERATION_READER = 127`.
- Follow-ups (not built): change hold moves on an existing block; read-only hold columns on the supplied reservation forms and readable record names in its list; releasing on archive (archive is refused while held); a database check for exactly one of order line / held-for line; re-holding a put-back (see Decisions).

## Claims
1. Nothing is held unless the owner ticks a move; a move back to the start or a move that ends the record never holds.
2. A chosen move holds every open stocked line (quantity less taken less already held, a waiting slip's quantity included) in the record's company; it refuses when more is needed than is free (on hand less every live reservation) and holds nothing.
3. A hold is relieved only when its stock is posted: the posting kernel relieves the record's own holds of the slipped lines by what the slip posts, in the slip's own transaction, reads every written row back column for column, and keeps the rest held on a new row. Preparing, discarding or a stale slip never touches a hold.
4. A chosen release move, every reopen move and every move that ends the record (Cancel, Close) release the record's Active holds once, only that record's and only in its company; each release writes a transition row.
5. Two hold moves, or a hold move and a first-party Reserve, on the last units of one stock identity never both keep them (stock identity locks, then the record lock).
6. The first-party Reserve and Release refuse a hold row; lines cannot change and the record cannot be archived while it holds stock.
7. The visual builder and the AI drafter build the same member from one catalog.

## Review items (REVISE at 68be408) → what changed
1. Hold dropped at prepare → **preferred fix**: `line-stock-draft.ts` no longer relieves; `inventory-posting-service.ts` plans relief under the stock locks (`planLineStockHoldRelief`), counts it as relief in the live-reservation check (as a shipment's reservation), applies it after the slip's state move (`applyLineStockHoldRelief`) and verifies it (`verifyLineStockHoldRelief`, registered for the reservation and coverage tables). Place need no longer subtracts waiting slips. Stale discard returns `capabilityResult.holdNotice` ("… was discarded; the parts stay held for this record."). Tests: window file subtests 1–3. Control `hold-kept-until-posted`.
2. Concurrency untested → window subtests 4 (two records, 3 rounds, all sessions released together behind a held table lock) and 5 (hold vs first-party Reserve). Control `hold-identity-locks` (removes every hold identity lock).
3. No transition row on release → every release goes through `nameRelease` (`recordTransitions`, company from RETURNING); census lists `line-stock-hold.ts` (state writers: new `namesChoice` class for a choice field, which X15's machine check does not cover; creation writers: 1/1). The original tip was red on both census tests.
4. First-party Release could release a hold → `release()` refuses a row with no order line; Reserve and Release refusals asserted (window subtest 8).
5. Hold could outlive its record → orchestrator ruling taken: every move into a state no move leaves always releases (`lineStockEndingMoves`, minted into `releaseMoves`, required by the declaration check, refused as a hold move, named in the approval sentence and on the form).
6. Header place change under a hold → a link is not a writable field, so an update cannot change it (asserted, subtest 8); the hold engine also refuses one (`location` role) should that ever change.
7. Item join without scope → tenant/environment (and company when the item has one) predicates in `line-stock-hold.ts` and the pre-existing `line-stock-draft.ts` join.
- Announce-themselves: older storage keeps the order line required, and rung 127 refuses the release there; reservation-number collisions raise a unique violation; a lock-order inversion is aborted by PostgreSQL; a Draft or order-line row naming a record is ignored by the engine and Active rows are not editable (Draft-only guard), so no hold can be forged; a reservation saved without an order line is refused by Reserve; Customize refuses a second `declareLineStock` on the same lines, so holds cannot be orphaned by re-declaration; adding a lifecycle move that ends a held record is refused loudly by the declaration check until its release is declared.
- Controls: `hold-release-own-record-once` relabelled (own record only); real double release is `hold-release-once` (state filter); release-side company predicate is `hold-release-company`.

## Decisions
- Orchestrator rulings (2026-12-18) recorded as taken, replacing "relief at prepare": relief only when posted; discard/expiry keeps the hold with a visible message; Cancel and every terminal state release, each as a transition row.
- Put-back: a hold ends when its stock is posted; a confirmed put-back returns that stock as free and is not re-held (re-holding needs the return posting to write holds; filed above). A later Take is still guarded by the kernel.
- Unchanged: widened `declareLineStock` v6 / `lineStock/v1`; locks before the request key; reservation numbers `<label>/<line>-<n> <line id head>`.

## Controls
`test/evidence/CUSTOM-RESERVATION-SOURCE-1.expected-red.json`, measured kills: `hold-never-over-free` → claim 2 (4) · `hold-released-on-cancel` → 4 (2) · `hold-release-own-record-once` → 4 (3) · `hold-company-stock-only` → 2 (1) · `hold-kept-until-posted` → 3 (3, review scenario A red with the second record's hold accepted) · `hold-identity-locks` → 5 (2) · `hold-release-once` → 4 (1) · `hold-release-company` → 4 (1).

## Gates
Lane, at the record-claim head: typecheck 0 errors; eslint and prettier clean on every touched file; `regen-shared --check` and `compile-app-release --check` current. Unit/architecture (24 files): 495/506; the 11 reds are environmental and unrelated (10 in `customization.test.ts` need commit `9853af4`, absent from this shallow clone; 1 hygiene test needs `docker ps`). `line-stock-hold` unit 4/4; both census tests green (red at 68be408).
PostgreSQL: `line-stock-hold-window` 9/9 (new), `line-stock-hold` 8/8, `line-stock` 14/14, `document-stock-issue` 13/13, `document-stock-return` 10/10, `fulfillment` 1/1, `reservation-live-read` 1/1. Expected-red: 8/8 reproduced and restored. Not run: full CI, browser suites.

## Test it yourself
```
# PostgreSQL: put scripts/dev/fake-docker.sh on PATH as docker
node --import tsx --test test/postgres/line-stock-hold-window.test.ts   # 8 steps, about 5 minutes
node --import tsx --test test/postgres/line-stock-hold.test.ts          # 7 steps
```
Plainly: a repair order holds 10 hoses at Parts used; press Take: the slip waits and a customer order for the same hoses still cannot confirm; confirm the slip: the hold is gone and stock is 0. Discard a waiting slip: the hold stays. Two orders for the last 4 confirmed at once: one holds 3, the other is told only 1 is free.
Not verified: the new form boxes in a browser; activation by a signed-in owner; full CI.
```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "CUSTOM-RESERVATION-SOURCE-1",
  "base": "3071170a5acda7a1bd0b53bcec4081c6be1a32cc",
  "head": "2c30df044cc839e436f18bb128437046605bed99",
  "changedPaths": [
    "apps/web/release/app.authored.json", "apps/web/release/app.compiled.json", "apps/web/src/customize-screen.ts",
    "package.json", "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/line-stock.ts",
    "packages/canonical-model/src/reader-rungs.ts", "packages/customization/src/ai-draft.ts", "packages/customization/src/apply/line-stock.ts",
    "packages/customization/src/line-stock-draft.ts", "packages/customization/src/line-stock.ts", "packages/domain/src/sales/definition.ts",
    "packages/postgres-provider/src/fulfillment-lifecycle.ts", "packages/postgres-provider/src/fulfillment.ts", "packages/postgres-provider/src/inventory-posting-service.ts",
    "packages/postgres-provider/src/line-stock-draft.ts", "packages/postgres-provider/src/line-stock-hold.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts",
    "test/architecture/record-creation-writers.test.ts", "test/architecture/record-state-writers.test.ts", "test/architecture/repository-hygiene.test.ts",
    "test/evidence/CUSTOM-RESERVATION-SOURCE-1.expected-red.json", "test/fixtures/section-blocks-s1/golden-renders.json", "test/helpers/line-stock-world.ts",
    "test/helpers/reachability-producers.ts", "test/postgres/line-stock-hold-window.test.ts", "test/postgres/line-stock-hold.test.ts",
    "test/unit/line-stock-hold.test.ts", "test/unit/sales-definition.test.ts"
  ],
  "symbols": [
    {"path": "packages/postgres-provider/src/line-stock-hold.ts", "name": "applyLineStockHold"}, {"path": "packages/postgres-provider/src/line-stock-hold.ts", "name": "lineStockHoldIdentities"},
    {"path": "packages/postgres-provider/src/line-stock-hold.ts", "name": "releaseLineStockHoldsOf"}, {"path": "packages/postgres-provider/src/line-stock-hold.ts", "name": "planLineStockHoldRelief"},
    {"path": "packages/postgres-provider/src/line-stock-hold.ts", "name": "applyLineStockHoldRelief"}, {"path": "packages/postgres-provider/src/line-stock-hold.ts", "name": "lineStockHoldsLive"},
    {"path": "packages/postgres-provider/src/inventory-posting-service.ts", "name": "verifyLineStockHoldRelief"}, {"path": "packages/postgres-provider/src/fulfillment-lifecycle.ts", "name": "reservedAtIdentity"},
    {"path": "packages/postgres-provider/src/fulfillment-lifecycle.ts", "name": "writeReservationCoverage"}, {"path": "packages/canonical-model/src/line-stock.ts", "name": "LINE_STOCK_HOLD_OPERATION_READER"},
    {"path": "packages/canonical-model/src/line-stock.ts", "name": "lineStockEndingMoves"}, {"path": "packages/customization/src/line-stock-draft.ts", "name": "lineStockHoldSentence"}
  ]
}
```
