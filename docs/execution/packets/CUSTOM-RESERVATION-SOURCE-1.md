# CUSTOM-RESERVATION-SOURCE-1 — Any owner-built document with item, quantity and location lines can hold stock at the step its owner chooses

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Branch `packet/CUSTOM-RESERVATION-SOURCE-1` from `claude/batch-240` at `3071170a5`. Critical paths touched: none of the §4 pathspecs (`inventory-posting-service.ts`, the materializer, migrations and the name baseline are unchanged). No migration, permission or grant.
CI tier: pending full
## Before (what existed, what was missing, the slice)
- Exists: "Lines take stock" (`declareLineStock` → `lineStock/v1`, `packages/canonical-model/src/line-stock.ts`) makes any company-owned record with Item/quantity/Location lines take stock through slips; reservations exist only as supplied rows whose `reservation_order_line` was required to a sales order line (`packages/domain/src/sales/definition.ts`), reserved by `fulfillment-lifecycle.ts reserve()`. The earlier lane's `reservation-source.ts` only reads eligibility; its boundary note (`claude/builder-reserve-source-1-971wbj`) found no way to write a hold.
- Missing: a hold step, a write path onto the same rows, release on cancel, relief when taken, and a Customize/AI choice.
- Slice: widen the existing change and binding with an optional `hold` (place moves, release moves); a hold engine (`packages/postgres-provider/src/line-stock-hold.ts`) that writes the supplied reservation row plus its coverage row; make `reservation_order_line` optional and add `held_for_record`/`held_for_line`.
- Reused: the boundary note's diagnosis; `reservation-source.ts` and the read-only figure files are unchanged (not needed).
- Follow-ups (not built): change the hold moves on an existing block (today only at declaration); a hold step for supplied sales orders; a database check for exactly one of order line / held-for line; releasing holds when a record is archived (today archive is refused while held); signed-in browser journey for the new form boxes.

## Claims
1. Nothing is held unless the owner ticks a move; a move back to the start can never hold (apply, declaration check `lineStock.hold`, drafter).
2. A chosen move holds every open stocked line (quantity less taken, waiting and already held) on a supplied reservation row in the record's company, `Active`, with its coverage row; never at an unchosen step.
3. A hold move that needs more than is free (on hand less every live reservation, holds included) refuses and holds nothing.
4. A chosen release move and every reopen move release the record's live holds once, and only that record's.
5. Preparing a slip releases the slipped lines' holds and re-holds any remainder; the kernel then confirms the slip.
6. The kernel's live-reservation check counts holds: a slip that would eat a hold is refused (`FULFILLMENT_RESERVATION_SHORTAGE`).
7. Another company's stock at the same place is never held.
8. Lines cannot change, and the record cannot be archived, while it holds stock.
9. The visual builder and the AI drafter build the same member from one catalog (`lineStockTargets`, `draftLineStock`).

## Decisions
- Widened `declareLineStock` (schema `v6`, optional `hold`) and `lineStock/v1` (optional `host.hold`) instead of a new change kind; reader rung `LINE_STOCK_HOLD_OPERATION_READER = 127` so an older runtime refuses the release.
- Relief happens when the slip is prepared (`line-stock-draft.ts`), not at confirmation, so the posting kernel stays untouched; between prepare and confirm the slipped quantity is not held (a confirm then fails loudly if stock went).
- Hold moves take the stock identity locks before the request key (new 8th argument to the generic write); the engine takes them again (re-entrant) under the record lock.
- The hold is a declared consequence of the move the actor is allowed to make; no permission was added or widened.
- `fulfillmentBinding` accepts either requiredness of `reservation_order_line` (older storage keeps it required).
- Reservation numbers: `<record label>/<line number>-<sequence> <line id head>` (the field is unique).

## Controls
`test/evidence/CUSTOM-RESERVATION-SOURCE-1.expected-red.json`, all killed by `test/postgres/line-stock-hold.test.ts`: `hold-never-over-free` → claim 3 · `hold-released-on-cancel` → claim 4 · `hold-release-own-record-once` → claim 4 (double release) · `hold-company-stock-only` → claim 7.

## Gates
Lane, at `a702c0b`: typecheck 0 errors; eslint and prettier clean on the 20 touched code files; `regen-shared --check` current; `compile-app-release --check` current. Unit/integration: 538/538 across 19 files (new `line-stock-hold` 4/4; `sales-definition` count pin 105→107; section goldens regenerated, release hash only). PostgreSQL: `line-stock-hold` 8/8 (243 s), `line-stock` 14/14, `fulfillment` and `reservation-live-read` green. Expected-red: 4/4 reproduced and restored (kills 4, 2, 2, 1). `compiler/performance-budget` was indeterminate under CPU load from the concurrent red run (not a budget failure). Not run: full CI, browser suites.

## Test it yourself
```
# PostgreSQL: put scripts/dev/fake-docker.sh on PATH as docker
node --import tsx --test test/postgres/line-stock-hold.test.ts   # 8 steps, about 4 minutes
node --import tsx --test test/unit/line-stock-hold.test.ts
```
Plainly: in Customize tick "Hold at Parts used" on a repair order's "Lines take stock", and "Hold at Confirm" plus "Release at Cancel" on a customer order. With 10 on hand, a repair order of 6 moved to Parts used holds 6; a customer order for 5 refuses to confirm ("Only 4 … is free"), one for 4 confirms; cancelling it frees the 4; Take turns the repair order's hold into its slip.

## Not verified
The new Customize form boxes in a browser; the slip remainder re-hold (partial slip) on PostgreSQL; the archive refusal; two concurrent hold moves on one stock identity; the supplied reserve route refusing a hold row; activation by a signed-in owner (the journey ships through the Customize service as the line-stock world does).
```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "CUSTOM-RESERVATION-SOURCE-1",
  "base": "3071170a5acda7a1bd0b53bcec4081c6be1a32cc",
  "head": "a702c0b38cee5aeac294cd8862d79b6886f1001b",
  "changedPaths": [
    "apps/web/release/app.authored.json", "apps/web/release/app.compiled.json",
    "apps/web/src/customize-screen.ts", "package.json",
    "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/line-stock.ts",
    "packages/canonical-model/src/reader-rungs.ts", "packages/customization/src/ai-draft.ts",
    "packages/customization/src/apply/line-stock.ts", "packages/customization/src/line-stock-draft.ts",
    "packages/customization/src/line-stock.ts", "packages/domain/src/sales/definition.ts",
    "packages/postgres-provider/src/fulfillment-lifecycle.ts", "packages/postgres-provider/src/fulfillment.ts",
    "packages/postgres-provider/src/line-stock-draft.ts", "packages/postgres-provider/src/line-stock-hold.ts",
    "packages/postgres-provider/src/module-runtime-interpreter.ts", "test/architecture/repository-hygiene.test.ts",
    "test/evidence/CUSTOM-RESERVATION-SOURCE-1.expected-red.json", "test/fixtures/section-blocks-s1/golden-renders.json",
    "test/helpers/line-stock-world.ts", "test/helpers/reachability-producers.ts",
    "test/postgres/line-stock-hold.test.ts", "test/unit/line-stock-hold.test.ts",
    "test/unit/sales-definition.test.ts"
  ],
  "symbols": [
    {"path": "packages/postgres-provider/src/line-stock-hold.ts", "name": "applyLineStockHold"},
    {"path": "packages/postgres-provider/src/line-stock-hold.ts", "name": "lineStockHoldIdentities"},
    {"path": "packages/postgres-provider/src/line-stock-hold.ts", "name": "relieveLineStockHolds"},
    {"path": "packages/postgres-provider/src/fulfillment-lifecycle.ts", "name": "reservedAtIdentity"},
    {"path": "packages/postgres-provider/src/fulfillment-lifecycle.ts", "name": "writeReservationCoverage"},
    {"path": "packages/canonical-model/src/line-stock.ts", "name": "LINE_STOCK_HOLD_OPERATION_READER"},
    {"path": "packages/canonical-model/src/line-stock.ts", "name": "hasLineStockHold"},
    {"path": "packages/customization/src/line-stock-draft.ts", "name": "lineStockHoldSentence"}
  ]
}
```
