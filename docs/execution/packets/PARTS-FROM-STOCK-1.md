# PARTS-FROM-STOCK-1 — lines of a Customize-built record take parts from stock through a slip a person confirms

Status: FIX ROUND 1 DONE
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47731926621
Critical by content (stock). Critical path touched: `module-storage-materializer.ts` (one additive rule, C29). No
migration; reader rung 92. Stops: none. Design: `docs/design-notes/PARTS-FROM-STOCK.md` (N1–N8 in §14, as built §15).

## Claims

1. `declareLineStock` (strict v6, recorded IDs) mints a slip, its lines and a return on `documentStock/v3` (quantity only),
   each in its own module, for any company-owned record with lines (C11; repair order and job).
2. Only the draft step readies a slip: no Ready operation exists, the slip's writers hold only in Draft, and no later
   change can add a hand move into Ready (A2, C12, P1).
3. Take prepares one slip from the stocked lines only (C3). Nothing moves until a person confirms it in the kernel's review.
4. While a slip waits, the lines cannot change (C15) and the record cannot go back to its initial state (C6), checked in
   the write's own transaction under the record's row lock, in the write's own company (P2).
5. Two Takes make one slip (C1). The next Take discards a slip from an earlier day (C17), only from Ready (C26, N8).
6. Outstanding subtracts returns (C2), ignores non-stocked, itemless and non-positive lines (C3, C21), keeps a taken
   line after a policy change (N6), and counts a slip line for another line or item as to put back (C13, C22).
7. The binding requires reader rung 92; its reopen moves must list every move into the initial state.
8. The draft operations name the slip, never the record (N4, C28). A live tenant activates its first stock document (C29).
9. Stock refusals read in plain words; each slip row opens the slip (`docs/execution/screenshots/PARTS-FROM-STOCK-1/`).

## Decisions

- "Nothing waiting" is a compiled `lineStock/v1` binding the interpreter enforces, not a formula operand (§15).
- Slip writers stay, Draft-only: the compiler owes them and the runtime runs them at o0. Only Ready waits.
- Rung 92 per the brief. PostgreSQL shard 63 (59 is CUSTOMIZE-LINK-LATER's; 60-62 reserved for BOOKING-SLOT-UI-1, X5-DOCGEN-1, LINK-SET-LATER S1).
- C1 holds the slip table in SHARE mode (unforced, the control survived). C27: 7 days of backdating; an 8-day slip refuses.
- Capability ID from `line-stock-route.json`. Drafter: dated `DRAFTER_EXCEPTIONS` row (slice 5).

## Controls

`test/evidence/PARTS-FROM-STOCK-1.expected-red.json` (21): unit `lsk-c2`, `-c3`, `-n6`, `-c21`, `-c22`, `-c13`,
`-floor-missing`, `-reopen-moves-unchecked`, `-n4-draft-names-record` (C28), `-a2-ready-operation` (C12),
`-materializer-two-names` (C29); PostgreSQL `lsk-c15`, `-c6`, `-c1`, `-c17`, `-c26`. The first 16 were killed on `f95259b35` (run 47718883829). Fix round 1 adds 5 (below).

## Gates

- Full CI green on the final code (line 4). Local: tsc, eslint, prettier, touched unit files; lease tests fail as root.

## Test it yourself

1. `corepack pnpm dev:reset`, `corepack pnpm dev`. In Customize build "Repair order" (one company): link "Take from" to
   Location, lines "Lines" (Qty decimal) with link "Item", lifecycle Open → Parts used (Reopen back). Approve, activate.
2. Draft `{"kind":"declareLineStock","schemaVersion":"v6","recordType":"northstar.app:entity.custom_repair_order",
   "lines":"northstar.app:relation.custom_repair_order_lines_parent","noun":"parts",
   "item":"northstar.app:relation.custom_repair_order_lines_item","quantity":"northstar.app:field.custom_repair_order_lines_qty",
   "location":{"on":"header","link":"northstar.app:relation.custom_repair_order_take_from"},"take":{"when":"button"},
   "costing":"quantityOnly"}`. Approve and activate.
3. Make a repair order with a line of 2 of a stocked item and a line with no item. Press More → Take parts from stock →
   Review → Confirm. "Parts from stock" shows the slip Ready; nothing has moved.
4. Change the line's quantity: refused ("A slip is waiting"). On the slip row press Open parts slip → More → Take from
   stock → Confirm: stock drops by 2, the slip is Taken. Taking more than is in stock refuses; nothing moves.
5. Automated: `test/unit/line-stock-customize.test.ts`, `test/postgres/line-stock.test.ts` (Docker).

## Owed

- Slice 2: put back, cuts, `settledOn`; retirement (N2, C10). Slice 3: cost (N1, C24); the record as cost object (D9).
  Slice 4: move and line triggers, `putBackOn`. Slice 5: drafter. The Stock column; labels in the kernel's review.
- N2 (review): a later Reopen move or first lifecycle on a host fails compile as `lineStock.reopenMoves` with no sentence
  or remedy; no route updates the list. Review N4-N8. A read is owed.

## Fix round 1 (review verdict FIX)

- P1: `lineStockDeclarationProblem` refuses (`lineStock.handMove`) any active move operation on the slip's or return's
  machine except Ready -> Discarded, so compile, activation and load refuse a later `extendLifecycle` move into Ready;
  apply refuses it too ("Parts slips are made ready only by Take."; the drafter goes through apply). Unit test and
  controls `lsk-p1-apply-refusal`, `lsk-p1-declaration-handmove`.
- P2: the guard and the draft look every row up by stored company and ID (the interpreter passes the write's company);
  the draft picks the company from the served address or the one live row the person may prepare in, never `rows[0]`.
  PostgreSQL C5 (two companies, reused IDs) and controls `lsk-p2-guard-line-company`, `-guard-waiting-company`,
  `-draft-lines-company`. The C5 test also reddens `lsk-c15` (declared there); `lsk-c1` was re-pointed.
- N1: design §15 says archive is deliberately unguarded. N3: the guard asserts read committed. N2 owed (above).
- Shard 63; main merged twice (#204, #206, #209, #210), `test:unit` order equals the producer's. All 10 touched or
  new controls green: run 47729092277 on `64ee6088c`; full CI on `8dc757eab`. No migration.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"PARTS-FROM-STOCK-1","base":"5b16fb51a86521fb5547ecbe9d96999c45b70b38","head":"8dc757eabbb44dbfa59dae10eb86fae86327c7f3","changedPaths":[".github/workflows/ci.yml","apps/api/src/erp-capabilities.ts","apps/web/src/customize-screen.ts","apps/web/src/gateway-error-codes.ts","apps/web/src/message-catalog.ts","apps/web/src/surface-runtime.ts","apps/web/test/browser/message-catalog.spec.ts","apps/web/test/surface-runtime-contract.test.ts","docs/design-notes/PARTS-FROM-STOCK.md","docs/execution/packets/PARTS-FROM-STOCK-1.md","docs/execution/packets/PARTS-FROM-STOCK-DESIGN.md","docs/execution/reviews/PARTS-FROM-STOCK-1-review.md","docs/execution/reviews/PARTS-FROM-STOCK-design-confirm.md","docs/execution/reviews/PARTS-FROM-STOCK-design-read.md","docs/execution/screenshots/PARTS-FROM-STOCK-1/1-before-1280.png","docs/execution/screenshots/PARTS-FROM-STOCK-1/1-before-390.png","docs/execution/screenshots/PARTS-FROM-STOCK-1/2-slip-ready-1280.png","docs/execution/screenshots/PARTS-FROM-STOCK-1/2-slip-ready-390.png","docs/execution/screenshots/PARTS-FROM-STOCK-1/3-take-review-1280.png","docs/execution/screenshots/PARTS-FROM-STOCK-1/3-take-review-390.png","docs/execution/screenshots/PARTS-FROM-STOCK-1/4-after-1280.png","docs/execution/screenshots/PARTS-FROM-STOCK-1/4-after-390.png","docs/execution/screenshots/PARTS-FROM-STOCK-1/5-not-enough-stock-1280.png","docs/execution/screenshots/PARTS-FROM-STOCK-1/5-not-enough-stock-390.png","package.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/index.ts","packages/canonical-model/src/line-stock-route.json","packages/canonical-model/src/line-stock.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/schemas.ts","packages/compiler/src/document-posting-admission.ts","packages/compiler/src/projections.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/apply.ts","packages/customization/src/apply/lifecycle.ts","packages/customization/src/apply/line-stock.ts","packages/customization/src/apply/shared.ts","packages/customization/src/authoring-rules.ts","packages/customization/src/index.ts","packages/customization/src/line-stock.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/upgrade-diagnostics.ts","packages/customization/src/upgrade-replay.ts","packages/postgres-provider/package.json","packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/line-stock-draft.ts","packages/postgres-provider/src/line-stock-guard.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/module-storage-materializer.ts","packages/runtime/src/semantic-operation-gateway.ts","scripts/run-matrix.sh","test/architecture/record-creation-writers.test.ts","test/architecture/record-state-writers.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/test-lock-observability.test.ts","test/architecture/test-reachability.test.ts","test/evidence/PARTS-FROM-STOCK-1.expected-red.json","test/fixtures/g2/language-conformance/decisions/PARTS-FROM-STOCK-1.json","test/helpers/line-stock-fixture.ts","test/helpers/line-stock-screenshots.ts","test/helpers/line-stock-world.ts","test/helpers/reachability-producers.ts","test/postgres/line-stock.test.ts","test/unit/customization-ai-draft-gates.test.ts","test/unit/customization-upgrade.test.ts","test/unit/line-stock-customize.test.ts"],"symbols":[{"path":"packages/customization/src/line-stock.ts","name":"DeclareLineStockSchema"},{"path":"packages/customization/src/line-stock.ts","name":"deriveLineStockIds"},{"path":"packages/customization/src/apply/line-stock.ts","name":"declareLineStock"},{"path":"packages/canonical-model/src/line-stock.ts","name":"LineStockBinding"},{"path":"packages/canonical-model/src/line-stock.ts","name":"lineStockDeclarationProblem"},{"path":"packages/canonical-model/src/line-stock.ts","name":"lineStockPosition"},{"path":"packages/postgres-provider/src/line-stock-guard.ts","name":"requireNothingWaiting"},{"path":"packages/postgres-provider/src/line-stock-draft.ts","name":"LINE_STOCK_DRAFT_FACTORY"},{"path":"packages/postgres-provider/src/module-storage-materializer.ts","name":"mergeExpectedTables"},{"path":"packages/canonical-model/src/line-stock.ts","name":"lineStockMintedEntities"}]}
```
