# APPROVAL-COMPOSES-1 — A record with a staff approval also takes, holds and puts back stock; Take can wait for the approval

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Packet P1 of `docs/design-notes/SMALLEST-CAPABILITY-SET.md` §4.2 (C4 × lifecycle). Branch `packet/APPROVAL-COMPOSES-1` from `claude/batch-241` `fc2b52794`.
No migration, permission, grant, kernel or posting change. Critical-adjacent (approval, stock): guarantees relied on are listed below.
Merged `origin/packet/CUSTOM-RESERVATION-SOURCE-1` at `40bfd6cb1` (not BUILT: no record on its branch; risk: its hold may still change under it). Its hold rung renumbered 127 → 129 by `regen-shared --after-merge`.

## Today, missing, slice (≤20 lines)
- **Exists.** `requireApproval` puts `moveApproval` on one transition (`apply/approval.ts`); the generic writer consumes the decision in the move's own transaction (`module-runtime-interpreter.ts` `consumeMoveApproval`, X30). `declareLineStock` mints the slip, return and draft step (`apply/line-stock.ts`); "nothing waiting" (`line-stock-guard.ts`) and the hold (`line-stock-hold.ts`) run in that same `prepareMutation`, before the decision is consumed.
- **Missing.** Apply refused the pair: "lifecycle is also moved by an approval" (`apply/line-stock.ts` `foreignMover`, discovery H25, H25b, S08). It refused only when stock came second; approval added after stock compiled, so the rule was order-dependent, not a guarantee. Nothing let Take wait for an approval.
- **Slice.** (1) An approval is no longer a "mover": it gates a generic move, so the waiting check, the hold and the consumption share one transaction under the record's row lock. A posting block still refuses (L11 unchanged). (2) One optional key on the existing member, `take.inStates`: the steps in which Take prepares a slip. The draft step reads the state under its `FOR UPDATE` lock and refuses elsewhere; every move out of those steps (`takeIn.leaveMoves`, exact, checked at compile/activation/load like `reopenMoves`) refuses while a slip waits. With the approval on the move into the first take step, an unapproved record never takes. Reader rung 130 refuses the release on an older runtime. (3) Screen form ("Take only while the record is", the approved step marked) and drafter (`takeIn`) share the `lineStockTargets` catalog; AI guidance names hold and takeIn. No new kind, no AI exception.
- **Follow-ups (listed, not built).** Approval beside `declareLifecycle.receiveStock` (a block-moved machine: X30 refuses it at compile) for row 25's receipt side; a Take button hidden outside its steps (surface conditions cannot OR states today); approval on the slip's own confirm.

## Requirement rows (§3) proven on owner-built records
- Row 12 (repair: parts off the van on an approved job): `handyman-discovery` H25 accepted, drafted and compiled with Take in Approved / In progress; H25b (with cost) accepted and compiled (not drafted on this base: INVENTORY-FOR-CUSTOM-APPS-1 adds `withCost`). PostgreSQL: `approval-composes` on an owner-built repair order.
- Row 25 / S08 (customer return with staff approval): `dist-discovery` S08 accepted, drafted, compiled; `approval-composes` unit compiles a customer return with approval + take states. The credit (P2) and receipt direction stay with P2/POSTING-RULES-1 and the follow-up above.
- S04 shape (approval on the move that holds): PostgreSQL case 2.

## Protected engine guarantees relied on (not changed)
- X30 single state writer: a move on an approved edge runs only if this transaction consumed a matching decision, re-checking the decider's grant and company (`move_approval_consume`, `0119`).
- Inventory kernel: only the draft step readies a slip; posting from Ready only; a Ready slip is frozen (PARTS-FROM-STOCK A2). Reservation rows counted by every availability check (CUSTOM-RESERVATION-SOURCE-1).
- Trust service receipt: a replay with the same key returns the stored result.

## Controls (test/evidence/APPROVAL-COMPOSES-1.expected-red.json, all run red)
- `approval-composes-unapproved-take`: without the step check an Open (unapproved) record gets a slip; kills all four PostgreSQL cases (its slip also eats the hold).
- `approval-composes-replay-holds-once`: a receipt treated as a miss re-executes the approved move.
- `approval-composes-revoked-approver`: dropping the decider re-check lets a revoked approver's decision move and hold.
- `approval-composes-leave-while-waiting`: ignoring leave moves lets Invoice run while a slip waits.
- `approval-composes-leave-moves-exact`: a binding missing a leave move is admitted at compile.
- Crossed company and wider grant: no new claim. The decision and hold stay in the record's stored company (X30, hold controls); no permission or grant is added.

## Gates (lane)
Typecheck clean (`NODE_OPTIONS=--max-old-space-size=5120`). ESLint and Prettier clean on touched files. `regen-shared --check` current.
Unit: 391/391 across `approval-composes` 5/5, line stock (customize, hold), handyman and dist discovery, customize screen and forms, reader rungs, AI drafts and parity, X30, X3, customization, posting requirements. `repository-hygiene` + `expected-red-live-target` 25/26: the one failure is the matrix-lock test needing real `docker ps` (sandbox has none).
PostgreSQL at the final tip: `approval-composes` 5/5, `line-stock` 14/14, `line-stock-hold` 8/8. Expected-red: 5/5 reproduced and restored.

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/approval-composes.test.ts` (about 3 minutes, 4 cases green).
2. `node --import tsx --test test/unit/approval-composes.test.ts test/unit/handyman-discovery.test.ts test/unit/dist-discovery.test.ts`.
3. In plain words: in Customize build a Repair order with lines (Item, Qty), a "Take from" location and the steps Open → Parts used → Done → Invoiced. Put a staff approval on "Parts used". Open "Lines take stock", tick "Parts used (after approval)" and "Done" under "Take only while the record is", and tick "Hold at Parts used". On a new order, Take says parts can be taken only at a later step, and Parts used asks for an approval. After someone else approves, Parts used holds the stock, Take prepares a slip, and Invoice refuses until the slip is confirmed.

## Decisions (one line each)
- Widened `declareLineStock.take` (button only) instead of `requireApproval`: the gate is on steps, so it also works with no approval at all.
- Take states are state IDs, and leave moves are derived and stored exactly (like `reopenMoves`), so a later lifecycle change that adds a move fails loudly at compile.
- `test/helpers/line-stock-world.ts` gained `before` and `member` options (shared helper, additive).
- The merged dependency's `package.json` conflict was resolved by taking the base and regenerating (AGENTS §5).
- No record-claim block: the range includes a dependency merge; `check-records.sh` rides the orchestrator batch.
