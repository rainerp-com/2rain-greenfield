# HOLD-WRITERS-1 — Every way a record moves meets its stock hold as the by-hand press does

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Branch `packet/HOLD-WRITERS-1` from `claude/batch-246b` `816ec676e`. Migration 0203 (provisional, next free). No permission, grant or reader rung. Critical: `db/migrations/**`, `inventory-posting-service.ts` (one refusal sentence). Shard postgres-153 (wired by the review-fix commits below).

## Today, missing, slice (≤20 lines)
- **Exists.** The by-hand press runs `requireNothingWaiting`, `applyLineStockHold`, calculations, then `rederiveHeaderLines` and `refreshOwnTotals` (`module-runtime-interpreter.ts` `#executeOperation`). The customer Decide door (`platform.contact_decide`, 0127) moves a record with its own UPDATE; its edge check (`contact_decision_edge`, twin `customerDecisionRefusal`) knew nothing of holds.
- **Missing (review of batch 246).** H1: a customer Accept/Decline could be a hold, release, take-leave or reopen move, or feed a step-reading calculation. M1: a linked move did not re-derive B's lines. M2: a hold move held the lines before the value their quantity reads was set. M3: a line's own move could change the held quantity under a hold or a waiting slip. M5: a held take whose record is archived refused raw.
- **Slice.** One shared check `customerDecisionStaffOnly` (canonical `line-stock.ts`) used by compile, apply and the Customize link form (no longer offers such moves); 0203 re-creates `contact_decision_edge` with the same two clause groups. M2/M3 checks at the end of `prepareMutationOnClient`, so the by-hand press, approved requests and linked moves all meet them. M1 in `#runLinkedMove`.
- **Follow-ups (not built).** The Decide door learning to hold and release (owner ruling 1, next packet); M2's fuller fix (hold after the lines re-derive, ruling 2); the SQL edge has no `linkedSteps` clause (compile has it; pre-existing); L4, L6, L7, L8, L9 (listed below).

## Findings, one line each
- **H1** refused at compile, apply and in SQL, sentence "A move that holds or releases stock, or that waits for a parts slip, is pressed by staff; a customer decision cannot make it." (and one for a calculation reading the step). Proven on PostgreSQL: the door's re-read returns no edge for Quick parts or Cancel, one for Done.
- **M1** fixed as ruled (re-derive lines, refresh own totals, changes on B's document). Cannot be built through Customize: a calculation may not read the step (PostgreSQL case keeps that refusal), and a linked move has no arguments. The fix is by reading only; no control.
- **M2** refused by name before anything is held: "This move sets a value the lines' quantities read, so stock cannot be held on it; set the value before this move." Only a changed value counts (the same Units again holds). Both branches proven.
- **M3** a line's move whose patch carries the binding's quantity, unit or limit gets the line edit's two refusals (live hold, waiting slip). Proven with a Drop move asking Per unit, which a derived Needed reads.
- **M4** not fixed here (OWNER-SEAT-3); OWNER-SEAT-2's record no longer promises raising a reviewer.
- **M5** COST-OBJECT-SOURCES-2 already has the sentence and the PostgreSQL case (a record with taken stock cannot be archived; reachable cause is a releaser without read). Its `STOCK_BOOKS_REFUSALS` hunk is taken byte-identical so the two merge cleanly; its test rides its packet.
- **L1** `LINE_STOCK_HOLD_REFUSED` is a linked step's rule (unit + PostgreSQL). **L2** PostgreSQL: a linked hold move holds, a linked reopen releases once, a waiting slip rolls the dispatch back, a short hold refuses as the rule. **L3** control added. **L10** control claim says it reds through `ledger.originClaimRequired`.
- **Ruling 4** the hold card adds: "Lines added or raised while nothing is held are not held until the next move that holds."
- **Listed, not built:** L4 (APPROVAL-COMPOSES-1 follow-up i), L5 (OWNER-SEAT-3), L6, L7, L8 (transient `NOWAIT` on a take), L9, L11 (moot).

## Review-fix commits by another session (`d41a0ed5d`..`018907344`, on top of `c0cba52f0`)
B1: a take-leave move blocks a customer decision only when it starts in a take step, and the door refuses while a slip waits (0203 grows `contact_decision_slip_waits` and replaces `contact_decide`). B2: the M2 check follows chained line values. An M1 provider-level PostgreSQL test (`hold-writers-linked-calculation.test.ts`), more controls, shard 153 in CI. This lane merged them (`git merge`, no rebase) and regenerated `db/schema.snapshot.json` for the grown 0203 (three definitions and one grant; the sandbox's collation swap of `attest_booking_approval` left out). This lane did not run their tests or controls; the hosted runs below did. Batch 246b takes a92e8d253; the later f7dacdf2d (an early refusal when a hold is saved) is not in it and goes with HOLD-EDIT-1.

## Gates (hosted, at `a92e8d253`, with the review-fix commits)
- Files, run 50586290495: hold-writers (PostgreSQL) 8/8 in 386 s, hold-writers-linked-calculation 1/1 in 89 s, customer-link-decisions 30/30, unit hold-writers 7/7.
- Controls, run 50586308690: 10 of this packet's 12 red as declared and restored. The other two were wrong declarations, not missed mutants, and are corrected on batch 246b: `hold-writers-decide-leave-take-step` (an earlier assertion failed first with another message; now red as declared and restored, on the laptop) and `hold-writers-decide-stock-sql` (the mutant also lets a move leave a take step, so the B1 case is a second kill; its hosted run is on the batch head 656114d50).
- X14-CUSTOMER-LINKS-S3 in the same run: 12 of the 13 re-pointed controls red as declared and restored; `x14-decide-transition-occurrence` was still running when this was written.

## Gates (lane, at `c0cba52f0`, before the review-fix commits)
Node 22.23.5 (sandbox; repo pins 22.22.2), PostgreSQL 16.
- Typecheck 0 errors; eslint and prettier clean on every touched file; `regen-shared --check` current; `db/schema.snapshot.json` regenerated (only the changed definition kept: the sandbox's collation swapped two unrelated overloads).
- Unit: hold-writers 5/5, customer-decision-admission 2/2, fab-gaps-2 14/14, move-kind 16/16, linked-step-move 16/16, approval-composes 22/22, signature-slot-admission 9/9, signature-slot-form 18/18, signature-slot-customize 23/23, guard-move-customize 10/10, customization-two-stage-draft 9/9, ai-builder-parity 21/21, line-stock-hold 5/5. Architecture: expected-red-live-target 13/13, record-state-writers 10/10, repository-hygiene 12/13 (the matrix-lock timing test fails on the base too, sandbox).
- PostgreSQL: hold-writers 5/5 (995 s; green again in each control's restored run), customer-link-decisions 30/30, linked-step-move 13/13, line-stock-hold 8/8.
- Expected-red: HOLD-WRITERS-1 6/6 red as declared and restored; X14-CUSTOMER-LINKS-S3 13 controls now re-pointed from 0127 to 0203 (the live definition): six edge controls here, seven `contact_decide` ones with the review fixes. In the lane only `x14-edge-approval-block` was run.
- Not run: `scripts/check-records.sh` (fails in the sandbox on a missing parent commit of the shallow clone); full CI (rides the batch).

## Controls (`test/evidence/HOLD-WRITERS-1.expected-red.json`, 12 entries)
Compile stock refusal; compile calculation refusal; MOVE-KIND-1 L3 shown state; SQL edge clause (0203); M2 refusal; M3 refusal. With the review fixes: a decision leaving a take step, at compile and in SQL; a waiting slip, in SQL; a calculation reading the step, in SQL; the M2 check along chained line values; a linked move re-deriving the lines.

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/hold-writers.test.ts` (about 16 min in the sandbox): a repair order holds parts at "Parts used" (asks Units) and "Quick parts"; its lines need Per unit × Units. Pressing Parts used with a new Units is refused in a sentence and nothing is held; with the same Units it holds. Dropping a held line with a new Per unit is refused ("Parts are held…"). A Dispatch's Start holds the job's parts, Stop releases them once, and is refused while a slip waits.
2. `node --import tsx --test test/unit/hold-writers.test.ts`: the link form stops offering Quick parts and Cancel once the hold is declared; drafting such a decision is refused in plain words.

## Decisions (one line each)
- M2 counts a value as set only when it differs from the stored one (decimals compared without trailing zeros); otherwise every move asking a value the lines read could never hold.
- M3 reuses the line edit's checks by presenting the line move as a line update to them (no new sentence).
- The SQL clauses mirror the TypeScript check exactly (binding lists and calculation inputs); the overload-order noise of the sandbox snapshot was left out, only the changed definition taken.
