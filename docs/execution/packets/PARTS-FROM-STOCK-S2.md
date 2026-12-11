# PARTS-FROM-STOCK-S2 — approval and line stock agree in either order; a move (Start, Parts used) takes the lines from stock

Status: BUILT (Critical review owed; full CI rides a train)
CI tier: full (pending)
Critical by content (stock guard); no §4 Critical pathspec, no migration, no rung (strict `lineStock/v1` key). Branch from
`origin/packet/TRAIN-3` `5ea65f0fd`. MFG-GAPS blocks 9 and 6 (`origin/packet/MFG-AUDIT-1`), read am. 5 and 9.
Stops: **one** — the screen form and drafter entry (below). Cost (moving average) is out: INV-VALUATION-DESIGN.

## Claims

1. Block 9, one rule both orders: an approval on any move of a record whose lines take stock refuses at apply whichever
   comes first (D01a: L11 sentence; D01c: L14 sentence `…keeps parts in step with stock ("Lines take stock"), so
   another block cannot move it.`). The declaration check (compile, activation, load) refuses the pair as
   `lineStock.approval` however written; X3 alone admitted it. Harm it closes: a move take posts before its approval.
2. `take: {when: 'move', moves}` applies (L6, L7): moves named by move operation or transition; recorded in the binding
   as `host.takeMoves` with every sibling move into the same states (N7); a move back into the initial state, a
   non-move and a record with no lifecycle refuse in a sentence; per-line take still refuses ("coming soon").
3. A take move commits only after its stock did (am. 9): inside the move's transaction, under the record's row lock,
   it refuses `LINE_STOCK_SLIP_WAITING` (`… is waiting. Take it from stock first.`) or `LINE_STOCK_NOT_SETTLED`
   (`Take the parts from stock first: 1 line is not settled.`), counting lines short of their quantity and stray slip
   lines, in the record's stored company. Nothing moves; the record stays where it was.
4. Stock moves exactly once and exactly: a confirmed slip moves 2, a replayed confirmation moves nothing; a raise from
   1.25 to 3 after the take holds the move until a second slip of 1.75 posts (total 3). The stock lock refuses the
   confirmation by name (`INVENTORY_PERIOD_CLOSED`) and the move stays refused. Non-stocked and itemless lines never hold it.
5. The page says it plainly: `OPERATION_STOCK_NOT_TAKEN` ("Take the lines from stock first"); the change summary
   names the waiting move(s). The release compiles in the isolated worker with a move take.

## Decisions

- Fail closed in both orders (design L11/L14; the read: "allow both together" is a separate design). Change approvals
  (`changes`) are not touched: staged edits run through the interpreter's line guard.
- Am. 9 "commit together" is met as design §4.4 orders it: the move can never commit without its stock; stock posted
  with the move not yet pressed is a visible, settled state (press the move again). One transaction would need the kernel.
- The guard reads lines and slips itself (`unsettledLines`), the same reads as the draft's step 4; no new rung: a
  rung-92 reader refuses the new strict key rather than skipping it.
- `settledOn`/`putBackOn` stay refused (put back is design slice 2). The page does not yet chain Take → confirm → move
  (§4.4 UX): the move refuses and the Take button stays on the record.
- PostgreSQL file in shard 64 (270 s + 200 s estimate ≤ 480; measured 118 s locally); re-measure from the first full run.

## STOP (b): screen form and drafter entry

`declareLineStock`'s form and drafter choice live in CUSTOMIZE-FORMS-1 (`line-stock-draft.ts`, `targets.ts`,
`ai-draft-kinds.ts`), merged and reverted on TRAIN-3 (`c1b5c1d1c`), alive on `origin/packet/CUSTOMIZE-FORMS-1`. Building
them here duplicates that lane (AGENTS §3 STOP b; stacking is forbidden). Options: (1) after FORMS-1 lands, this lane
adds `take` to `LineStockDraft` (listed moves: active generic moves not into the initial state), passes it through
`lineStockMember`, and removes nothing else; (2) FORMS-1's lane adds it. Recommend (1), ~40 lines and one test.

## Controls

`test/evidence/PARTS-FROM-STOCK-S2.expected-red.json` (5), all reproduced red and restored locally on `ae1da5edb`:
`pfs2-move-commits-without-slip` (claim 3, kills 4), `pfs2-settled-ignores-under-take` (claim 4, kills 2),
`pfs2-n7-sibling-unguarded` (claim 2), `pfs2-b9-approval-after-stock-applies` (claim 1, D01c at apply),
`pfs2-b9-approval-compiles` (claim 1, declaration check). SQL mutations keep every bound `$n` referenced.

## Gates

- Local on `8457619b8`: typecheck, eslint, prettier, `regen-shared --check` clean. test:unit 1465: 1451 pass, 14 red in
  five files only from the shallow clone (missing commit `9853af4f`); fetched, those files 137/137. Unit file 7/7.
- PostgreSQL (sandbox recipe): `line-stock-move` 7/7 (118 s); slice 1 `line-stock` rerun green. rental-customize-
  discovery 52/52, slowest isolated compile 40.8 s (limit 90 s unchanged). Browser `message-catalog.spec.ts` not run.
- Full CI: pending (rides a train).

## Test it yourself

1. `corepack pnpm dev:reset`, `corepack pnpm dev`. Build the Repair order of PARTS-FROM-STOCK-1 step 1.
2. Draft its "Lines take stock" with `"take":{"when":"move","moves":["northstar.app:operation.custom_repair_order_action_parts_used"]}`.
   The review says `"Parts used" moves a Repair order on only once every line …`. Approve, activate.
3. Repair order with 2 of a stocked item: press Parts used → "Take the lines from stock first". Take parts from stock →
   Parts used → refused (slip waiting). Open the slip → Take from stock → Confirm: stock −2. Parts used now moves.
4. Requirement "Approve Done" on that Repair order → refused with the L14 sentence. Automated: the two files above.

## Owed

- Form + drafter (STOP); §4.4 page chaining; an apply sentence for a later sibling move into a take state (compile
  refuses `lineStock.takeMoves`, as N2); cost via `costLater` (INV-VALUATION). MFG-GAPS, on the train carrying the
  audit: D01 accepted/compiles (drafter false), D01c refused (L14), D01a unchanged; block 9 closed; block 6 partly.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"PARTS-FROM-STOCK-S2","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"8457619b8e38eaf6322aa0c8a58663210e6136a7","changedPaths":["apps/web/src/gateway-error-codes.ts","apps/web/src/message-catalog.ts","apps/web/src/surface-runtime.ts","apps/web/test/browser/message-catalog.spec.ts","apps/web/test/surface-runtime-contract.test.ts","package.json","packages/canonical-model/src/line-stock.ts","packages/customization/src/apply/approval.ts","packages/customization/src/apply/line-stock.ts","packages/customization/src/render.ts","packages/postgres-provider/src/line-stock-guard.ts","test/architecture/repository-hygiene.test.ts","test/evidence/PARTS-FROM-STOCK-S2.expected-red.json","test/helpers/line-stock-world.ts","test/helpers/reachability-producers.ts","test/postgres/line-stock-move.test.ts","test/unit/line-stock-customize.test.ts","test/unit/line-stock-move.test.ts"],"symbols":[{"path":"packages/canonical-model/src/line-stock.ts","name":"machineHasApproval"},{"path":"packages/canonical-model/src/line-stock.ts","name":"lineStockHosts"},{"path":"packages/canonical-model/src/line-stock.ts","name":"takeMovesOf"},{"path":"packages/canonical-model/src/line-stock.ts","name":"lineStockDeclarationProblem"},{"path":"packages/customization/src/apply/approval.ts","name":"requireApproval"},{"path":"packages/customization/src/apply/line-stock.ts","name":"declareLineStock"},{"path":"packages/postgres-provider/src/line-stock-guard.ts","name":"requireNothingWaiting"},{"path":"packages/postgres-provider/src/line-stock-guard.ts","name":"LINE_STOCK_NOT_SETTLED"}]}
```
