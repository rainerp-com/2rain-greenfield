# PARTS-FROM-STOCK-1 — lines of a Customize-built record take parts from stock through a slip a person confirms

Status: BUILT
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47718881566
Critical by content (stock). Critical path touched: `module-storage-materializer.ts` (one additive rule, C29). No
migration; reader rung 92. Stops: none. Design: `docs/design-notes/PARTS-FROM-STOCK.md` (N1–N8 in §14, as built §15).

## Claims

1. `declareLineStock` (strict v6, recorded IDs) mints a slip, its lines and a return on `documentStock/v3`
   (quantity only), each in its own module, for any company-owned record with lines (C11; repair order and job).
2. Only the draft step readies a slip: no Ready operation exists, the slip's generic writers hold only in Draft, and a
   hand-made slip is never readied or confirmed (A2, C12).
3. Take prepares one slip from the stocked lines only (C3). Nothing moves until a person confirms it in the kernel's
   review, which then moves the location by the lines' quantity.
4. While a slip waits, the lines cannot change (C15) and the record cannot go back to its initial state (C6). The check
   runs in the write's own transaction, under the record's row lock.
5. Two Takes make one slip (C1). The next Take discards a slip from an earlier business day (C17), only from Ready, so a
   slip a confirmation took first is never discarded (C26, N8).
6. Outstanding subtracts returns (C2), ignores non-stocked, itemless and non-positive lines (C3, C21), keeps a taken
   line after a policy change (N6), and counts a slip line for another line or item as to put back (C13, C22).
7. The binding requires reader rung 92, which an older runtime refuses. Its reopen moves must list every move into the
   initial state.
8. The draft operations name the slip, never the record; a record whose lines carry a total still compiles (N4, C28).
9. A live tenant activates its first stock document: naming the existing quantity column is additive, and two names
   still conflict (C29).
10. Stock refusals read in plain words; each slip row opens the slip. Screenshots: `docs/execution/screenshots/PARTS-FROM-STOCK-1/`.

## Decisions

- "Nothing waiting" is a compiled `lineStock/v1` binding the interpreter enforces, not a formula operand. The binder
  refuses archive and restore, the grammar is shared with workflows, and its messages are fixed (§15).
- Slip writers stay, Draft-only: the compiler owes them, the runtime runs them at o0, verification creates records.
  Only Ready waits.
- Rung 92 per the brief. PostgreSQL shard 60: 59 went to CUSTOMIZE-LINK-LATER, merged from main here (58 had no room).
- C1 holds the slip table in SHARE mode to force the race (unforced, the control survived on CI).
- C27: the tenant allows 7 days of backdating; an 8-day slip is refused (backdate bound, or negative stock then).
- Capability ID read from `line-stock-route.json` (press law). Drafter: dated `DRAFTER_EXCEPTIONS` row (slice 5).

## Controls

`test/evidence/PARTS-FROM-STOCK-1.expected-red.json` (16): unit `lsk-c2`, `-c3`, `-n6`, `-c21`, `-c22`, `-c13`,
`-floor-missing`, `-reopen-moves-unchecked`, `-n4-draft-names-record` (C28), `-a2-ready-operation` (C12),
`-materializer-two-names` (C29); PostgreSQL `lsk-c15`, `-c6`, `-c1`, `-c17`, `-c26`. All 16 killed with the declared reason and restored green on CI:
https://github.com/rainerp-com/2rain-greenfield/actions/runs/47718883829 (evidence.yml, head `f95259b35`).

## Gates

- Full CI green on `f95259b35` (86 jobs, 2 skipped; run above); the tip adds this record only. check-records (build
  mode, reported): the head has no `Packet:` trailer; pushed commits are not rewritten.
- Local, at the merge `b0fb0877d`: tsc, eslint and prettier clean; unit 1147/1147; architecture 366/368, where the
  two lease tests fail as root (as for BILLING-BINDINGS-1A); PostgreSQL `line-stock` 11/11 (Docker, 286 s). The 11 unit
  controls and the 5 PostgreSQL mutations were reproduced locally.

## Test it yourself

1. `corepack pnpm dev:reset`, then `corepack pnpm dev`. In Customize, build "Repair order" (one company) with a link
   "Take from" to Location, a lines table "Lines" (Qty as a decimal) with a link "Item" to Item, and a lifecycle Open →
   Parts used (with Reopen back to Open). Approve and activate.
2. Draft `{"kind":"declareLineStock","schemaVersion":"v6","recordType":"northstar.app:entity.custom_repair_order",
   "lines":"northstar.app:relation.custom_repair_order_lines_parent","noun":"parts",
   "item":"northstar.app:relation.custom_repair_order_lines_item","quantity":"northstar.app:field.custom_repair_order_lines_qty",
   "location":{"on":"header","link":"northstar.app:relation.custom_repair_order_take_from"},"take":{"when":"button"},
   "costing":"quantityOnly"}`. The summary says lines take stock and nobody makes a slip by hand. Approve and activate.
3. Make a repair order with a line of 2 of a stocked item and a line with no item. Press More → Take parts from stock →
   Review → Confirm. "Parts from stock" shows the slip Ready; nothing has moved.
4. Change the line's quantity: refused ("A slip is waiting"). On the slip row press Open parts slip → More → Take from
   stock → Confirm. Stock by location drops by 2, and the slip is Taken.
5. Take more than is in stock and confirm: "Not enough stock"; nothing moves.
6. Automated: `test/unit/line-stock-customize.test.ts`; with Docker `test/postgres/line-stock.test.ts`.

## Owed

- Slice 2: put back, cuts, `settledOn` (N5, N7 siblings); retirement (N2, C10). Slice 3: with cost (N1, C24); the record
  as a cost object (D9). Slice 4: move and line triggers, `putBackOn` with `allBack`. Slice 5: drafter.
- The Stock column (provider read model); labels in the kernel's review; a PostgreSQL C5 case. A read is owed.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"PARTS-FROM-STOCK-1","base":"dc796080b2a8a15d9244c384e34dc83e2f0e0afc","head":"f95259b352a166f4f9f5a23ab49f7f1a11bcd1a7","changedPaths":[".github/workflows/ci.yml","apps/api/src/erp-capabilities.ts","apps/web/src/customize-screen.ts","apps/web/src/gateway-error-codes.ts","apps/web/src/message-catalog.ts","apps/web/src/surface-runtime.ts","apps/web/test/browser/message-catalog.spec.ts","apps/web/test/surface-runtime-contract.test.ts","docs/design-notes/PARTS-FROM-STOCK.md","docs/execution/packets/PARTS-FROM-STOCK-1.md","docs/execution/packets/PARTS-FROM-STOCK-DESIGN.md","docs/execution/reviews/PARTS-FROM-STOCK-design-confirm.md","docs/execution/reviews/PARTS-FROM-STOCK-design-read.md","docs/execution/screenshots/PARTS-FROM-STOCK-1/1-before-1280.png","docs/execution/screenshots/PARTS-FROM-STOCK-1/1-before-390.png","docs/execution/screenshots/PARTS-FROM-STOCK-1/2-slip-ready-1280.png","docs/execution/screenshots/PARTS-FROM-STOCK-1/2-slip-ready-390.png","docs/execution/screenshots/PARTS-FROM-STOCK-1/3-take-review-1280.png","docs/execution/screenshots/PARTS-FROM-STOCK-1/3-take-review-390.png","docs/execution/screenshots/PARTS-FROM-STOCK-1/4-after-1280.png","docs/execution/screenshots/PARTS-FROM-STOCK-1/4-after-390.png","docs/execution/screenshots/PARTS-FROM-STOCK-1/5-not-enough-stock-1280.png","docs/execution/screenshots/PARTS-FROM-STOCK-1/5-not-enough-stock-390.png","package.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/index.ts","packages/canonical-model/src/line-stock-route.json","packages/canonical-model/src/line-stock.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/schemas.ts","packages/compiler/src/document-posting-admission.ts","packages/compiler/src/projections.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/apply.ts","packages/customization/src/apply/line-stock.ts","packages/customization/src/apply/shared.ts","packages/customization/src/authoring-rules.ts","packages/customization/src/index.ts","packages/customization/src/line-stock.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/upgrade-diagnostics.ts","packages/customization/src/upgrade-replay.ts","packages/postgres-provider/package.json","packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/line-stock-draft.ts","packages/postgres-provider/src/line-stock-guard.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/module-storage-materializer.ts","packages/runtime/src/semantic-operation-gateway.ts","scripts/run-matrix.sh","test/architecture/record-creation-writers.test.ts","test/architecture/record-state-writers.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/test-lock-observability.test.ts","test/evidence/PARTS-FROM-STOCK-1.expected-red.json","test/fixtures/g2/language-conformance/decisions/PARTS-FROM-STOCK-1.json","test/helpers/line-stock-fixture.ts","test/helpers/line-stock-screenshots.ts","test/helpers/line-stock-world.ts","test/helpers/reachability-producers.ts","test/postgres/line-stock.test.ts","test/unit/customization-ai-draft-gates.test.ts","test/unit/customization-upgrade.test.ts","test/unit/line-stock-customize.test.ts"],"symbols":[{"path":"packages/customization/src/line-stock.ts","name":"DeclareLineStockSchema"},{"path":"packages/customization/src/line-stock.ts","name":"deriveLineStockIds"},{"path":"packages/customization/src/apply/line-stock.ts","name":"declareLineStock"},{"path":"packages/canonical-model/src/line-stock.ts","name":"LineStockBinding"},{"path":"packages/canonical-model/src/line-stock.ts","name":"lineStockDeclarationProblem"},{"path":"packages/canonical-model/src/line-stock.ts","name":"lineStockPosition"},{"path":"packages/postgres-provider/src/line-stock-guard.ts","name":"requireNothingWaiting"},{"path":"packages/postgres-provider/src/line-stock-draft.ts","name":"LINE_STOCK_DRAFT_FACTORY"},{"path":"packages/postgres-provider/src/module-storage-materializer.ts","name":"mergeExpectedTables"}]}
```
