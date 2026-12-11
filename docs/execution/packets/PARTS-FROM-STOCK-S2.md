# PARTS-FROM-STOCK-S2 — approval and line stock agree in either order; a move (Start, Parts used) takes the lines from stock

Status: STOP (fix round: findings 1-3, 5-7 fixed; finding 4, one transaction, needs the posting kernel: STOP (d))
CI tier: pending full
Critical by content (stock guard); no §4 Critical pathspec, no migration, no rung (strict `lineStock/v1` key). Branch from
`origin/packet/TRAIN-3` `5ea65f0fd`. MFG-GAPS blocks 9 and 6 (`origin/packet/MFG-AUDIT-1`), read am. 5 and 9.
Stops: **two** — the screen form and drafter entry; finding 4 (below). Cost (moving average) is out: INV-VALUATION-DESIGN.

## Claims

1. Block 9, one rule both orders: an approval on any move of a record whose lines take stock refuses at apply whichever
   comes first (D01a: L11 sentence; D01c: L14 sentence `…keeps parts in step with stock ("Lines take stock"), so
   another block cannot move it.`). The declaration check (compile, activation, load) refuses the pair as
   `lineStock.approval` however written; X3 alone admitted it. Harm it closes: a move take posts before its approval.
   **Behaviour change (MFG read ans. 3):** a release that already has line stock and an approval on one record now
   refuses at publish, activation and load (`lineStock.approval`); take the approval (or the line stock) off.
2. `take: {when: 'move', moves}` applies (L6, L7): moves named by move operation or transition; recorded in the binding
   as `host.takeMoves` with every sibling move into the same states (N7); a move back into the initial state, a
   non-move and a record with no lifecycle refuse in a sentence; per-line take still refuses ("coming soon").
3. A take move never commits without its stock: inside the move's transaction, under the record's row lock, it
   refuses `LINE_STOCK_NOT_SETTLED` for a waiting slip (`… is waiting. Take it from stock first.`) or for each line short
   of its quantity, named (`Take the parts from stock first: line 1 needs 2 more.`), in the record's stored company
   only. Lines taken at or above their quantity (a cut) and lines removed after the take never hold it (nobody is
   stuck): Take lists them, `To put back (coming soon): line 1, 1.`. Nothing moves; the record stays where it was.
4. Stock moves exactly once and exactly: a confirmed slip moves 2, a replayed confirmation moves nothing; a raise from
   1.25 to 3 after the take holds the move until a second slip of 1.75 posts (total 3). The stock lock refuses the
   confirmation by name (`INVENTORY_PERIOD_CLOSED`) and the move stays refused. Non-stocked and itemless lines never hold it.
5. The page: `OPERATION_STOCK_NOT_TAKEN` ("Take the lines from stock first"); the summary names the waiting move(s).

## Decisions

- Fail closed in both orders (design L11/L14); change approvals are not touched (staged edits meet the line guard).
- The guard reads lines and slips itself (`shortLines`, the draft's step-4 reads); no new rung. Its company filter is
  proved by calling it: a move on a record ID stored in two companies refuses earlier (`MODULE_RECORD_NOT_FOUND`).
- `settledOn`/`putBackOn` stay refused (put back is design slice 2); no Take → confirm → move page chaining yet.
- Catalog count pin 63 (this packet's new code had left `surface-runtime-contract` red). PostgreSQL file in shard 64.

## STOP (b): screen form and drafter entry

`declareLineStock`'s form and drafter live in CUSTOMIZE-FORMS-1 (reverted on TRAIN-3 `c1b5c1d1c`, alive on its branch);
building them here duplicates that lane. Recommend: after FORMS-1 lands, this lane adds `take` to `LineStockDraft`.

## STOP (d): finding 4, take and move in one transaction

The slip's stock post runs in the posting kernel's own transaction (`inventory-posting-service.ts` `#post`, §4 Critical)
under a grant for the slip operation; its observed-write-set check refuses any write it does not derive, a host move
included. One transaction needs a kernel design, serialized with the other kernel verticals. Today the move never
commits without its stock. Owner: (1) design a "post and move" kernel entry (INV-VALUATION lane), or (2) rule stock-first.

## Controls

`test/evidence/PARTS-FROM-STOCK-S2.expected-red.json`, 13, each run red for its reason and restored on `7f00bebe`: the 5
earlier, plus `pfs2-overtaken-holds`, `-stray-holds`, `-putback-unlisted` (1), `-other-company-lines-hold`, `-other-company-slips-free`
(2), `-refusal-names-lines`, `-summary-says-lines` (3), `-waiting-slip-forward-code` (5). `$n` stay referenced. Finding 6
(duplicate union member) has no behaviour to red: typecheck and eslint gate it.

## Gates

- Fix round on `7f00bebe`: typecheck, eslint, prettier, `regen-shared` current. test:unit 1549/1549 (after
  `git fetch --unshallow`; 21 shallow-clone reds before it). rental-customize-discovery 51/51 (limit 90 s unchanged).
- PostgreSQL (sandbox recipe): `line-stock-move` 10/10 (~120 s), `line-stock` 13/13 (125 s). Browser spec not run.
- Full CI: pending (rides a train).

## Test it yourself

1. `corepack pnpm dev:reset`, `corepack pnpm dev`. Build the Repair order of PARTS-FROM-STOCK-1 step 1.
2. Draft its "Lines take stock" with `"take":{"when":"move","moves":["northstar.app:operation.custom_repair_order_action_parts_used"]}`.
   The review says `"Parts used" moves a Repair order on only once every line …`. Approve, activate.
3. Repair order with 2 of a stocked item: press Parts used → "Take the lines from stock first". Take parts from stock →
   Parts used → refused (slip waiting). Open the slip → Take from stock → Confirm: stock −2. Parts used now moves.
4. Requirement "Approve Done" on that Repair order → refused with the L14 sentence. Automated: the two files above.

## Owed

- Form + drafter, finding 4 (STOPs); §4.4 page chaining; a put-back panel; an apply sentence for a later sibling move
  into a take state; cost via `costLater`. MFG-GAPS: D01 accepted, D01c refused (L14); block 9 closed; block 6 partly.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"PARTS-FROM-STOCK-S2","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"88e4fc0150fc1d1460066eb67714807b3e15ca8f","changedPaths":["apps/web/src/gateway-error-codes.ts","apps/web/src/message-catalog.ts","apps/web/src/surface-runtime.ts","apps/web/test/browser/message-catalog.spec.ts","apps/web/test/surface-runtime-contract.test.ts","docs/execution/packets/PARTS-FROM-STOCK-S2.md","docs/execution/reviews/PARTS-FROM-STOCK-S2-review.md","package.json","packages/canonical-model/src/line-stock.ts","packages/customization/src/apply/approval.ts","packages/customization/src/apply/line-stock.ts","packages/customization/src/render.ts","packages/postgres-provider/src/line-stock-draft.ts","packages/postgres-provider/src/line-stock-guard.ts","test/architecture/repository-hygiene.test.ts","test/evidence/PARTS-FROM-STOCK-S2.expected-red.json","test/helpers/line-stock-world.ts","test/helpers/reachability-producers.ts","test/postgres/line-stock-move.test.ts","test/unit/line-stock-customize.test.ts","test/unit/line-stock-move.test.ts"],"symbols":[{"path":"packages/canonical-model/src/line-stock.ts","name":"machineHasApproval"},{"path":"packages/canonical-model/src/line-stock.ts","name":"lineStockHosts"},{"path":"packages/canonical-model/src/line-stock.ts","name":"takeMovesOf"},{"path":"packages/canonical-model/src/line-stock.ts","name":"lineStockDeclarationProblem"},{"path":"packages/customization/src/apply/approval.ts","name":"requireApproval"},{"path":"packages/customization/src/apply/line-stock.ts","name":"declareLineStock"},{"path":"packages/postgres-provider/src/line-stock-guard.ts","name":"requireNothingWaiting"},{"path":"packages/postgres-provider/src/line-stock-guard.ts","name":"LINE_STOCK_NOT_SETTLED"}]}
```
