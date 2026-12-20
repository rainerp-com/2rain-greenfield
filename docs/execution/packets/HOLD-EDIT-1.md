# HOLD-EDIT-1 — An owner changes how an existing record type takes and holds stock

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
Branch `packet/HOLD-EDIT-1` from `packet/MOVE-KIND-1` `d6c05f6cb`; merged `claude/batch-246b` (`855e9dfa`) and `packet/HOLD-WRITERS-1` at `3e5cd971` (`5d6c0452`). No migration of its own (HOLD-WRITERS-1's 0203 rides unchanged), no permission or grant, no serializer or kernel change. Run time: one read on the record page (why a customer decision is refused, below). Reader rung 139 (provisional). Critical: stock. Shard `postgres-154` (provisional; HOLD-WRITERS-1 holds 153; touches `.github/workflows/ci.yml`, so a Critical read is owed).
CI tier: pending full

## Today, missing, slice (≤20 lines)
- **Exists.** A "Lines take stock" binding (`canonical-model/src/line-stock.ts`) was written once by `declareLineStock`; `extendLifecycle` never touched it: (a) a new move on a type with take steps failed compile; (b) MOVE-KIND-1 M3 could not add the hold it needed; (c) `rederiveHoldsForMeanings` dropped attributes it did not know.
- **Slice (widened kind).** `extendLifecycle.stock: { lines, moves?: [{action, does: holds|releases|leaves}], takeIn?, beforeApproval? }`. `apply/line-stock-edit.ts` `redeclareLineStock` derives every binding fact again with the fresh-declaration functions; form "How <record> holds stock", catalog, drafter and card share one member (AI parity row `screen editLineStock`).
- **Records in flight.** Publishing moves no stock; the next move follows the new rule; a pending approval is bound to the release, so the move is approved again (card `inFlightCard`). The binding remembers where records may stand (`hold.inFlight`) and refuses a change that lets one reach a take step holding nothing, naming the step and the way.
- **Follow-ups (not built).** HOLD-HISTORY-PRUNE (forget a remembered step once no open record stands at it; needs a read of the data at publish). HOLD-REMOVE (remove a hold, keep releasing holds placed under it). Take at every step again. "Record part costs in each Job's profit" (attributes are kept; a loss is refused).

## Round 2 (review of `573508675`, REVISE) — item → what changed
- **B1** (copied rule froze a live lifecycle): `newlyStaffOnly` in `line-stock-edit.ts` refuses only when a customer-decided move newly joins one of `reopenMoves`, `hold.placeMoves/releaseMoves/approvedMoves`, `takeIn.leaveMoves`, compared list by list with the binding before the member; each new membership is read by the shared predicate on the authored definition with the candidate binding put in (cut to that membership), so it sees the move's from-step. Sentence names the link and the move (`HOLD_EDIT_SENTENCES.customerDecided`). Unit: M4 case (now named sentences, plus an older binding whose decided move already holds takes a plain new step), a take-steps case (Decline already a leave move; plain new step applied; Take moved so Accept leaves from a take step: refused; Decline made a release: refused), the handyman Job (H01–H25, H25 kept) gaining "Waiting for parts", by apply and by upgrade replay. Controls: `hold-edit-customer-decision` re-measured, `hold-edit-decided-newly`, `hold-edit-decided-from-step`.
- **M1 / ruling 1**: merged HOLD-WRITERS-1; its narrowed `customerDecisionStaffOnly` is the only definition (`grep -c` = 1), this packet's copy deleted. The call passes the authored definition (M1.2). Return values unchanged (`'stock'`).
- **M1 scenario / ruling 3**: chosen: keep the door's run-time slip check, which HOLD-WRITERS-1's record relies on ("the door refuses while a slip waits", `contact_decision_slip_waits`). No take-step edit is refused for a waiting slip; `takeIn.leaveMoves` is recomputed on every take-step change, which that check reads.
- **Ruling 3b**: PostgreSQL case in `test/postgres/hold-edit.test.ts` (customer-link fixture, real `contact_decide`): Take at Open/Parts used/Revised, a slip Ready at Open, Take moved to Done, the customer's Approve is refused, nothing moves, then staff discard the slip and the same Approve moves the record. Staff read why on the record: `contactAccess` returns `notices` and the Customer access panel prints "<link>: the customer cannot approve while parts slip <name> is waiting, and a customer who tries is refused. Take or discard the slip, then the customer can decide." (`line-stock-guard.ts` `customerDecisionsHeldBySlip`, read only, no new grant). Control `hold-edit-decide-slip-waits` on 0203's one call.
- **Ruling 3c**: HOLD-WRITERS-1 `f7dacdf2` (a hold saved after a decision link that makes one of its moves is refused in `apply/line-stock.ts`) rides here; control `hold-edit-rides-hold-writers-late-hold`. Also riding: 0203's Decide definer classified in `record-state-writers.test.ts` (it failed there on the merged tree).
- **M2 / ruling 4**: accepted; limits below; HOLD-HISTORY-PRUNE listed. The refusal already names the step and the way and says records already there, not new ones, are the problem.
- **M3**: shard renumbered 153 → 154 in ci.yml (matrix and step), package.json (script, both aggregates), run-matrix.sh, producers, lock test, file header. Rung 139 still free.
- **Ruling 5**: read: a draft made on an older release is refused at approval ("draft it again"; no rebase exists); no path joins two drafts (two members of one draft: H2 unit case); `importTemplate` is a channel name on the same draft path; upgrade replay applies members in order (`replayCustomizationPatches`). Unit test: replay derives the same remembered steps and refuses the second change. No path copies a `lineStock` block from another definition.
- **Rulings (review list)**: ruling 1 holds in apply and form; compile sees only one release (a hold with no place move is a schema error), every writer of the binding is apply. Ruling 2's limit stands (below).

## Round 1 (review of `41557f6a1`) — kept
H1 hold removal refused by name (apply, compile, form). H2 `hold.inFlight {held, unheld, declined}` with rule C, checked at compile and load (`lineStockInFlightProblem`, rung 139). M1 stale form refused. M2 first hold allowed, said on card and form. M3 shard. M4 built, narrowed in round 2. L1–L7 closed, L5 and L8 unchanged (pre-existing / harmless).

## Limits (said plainly)
- The memory never forgets (ruling 4): a step stays remembered after the last record leaves it; it forbids for good only taking the hold role from a move between a remembered unheld step and a take step, or making such a step a take step. No way out until HOLD-HISTORY-PRUNE.
- Compile checks the memory contains what a new record reaches and is safe; it cannot tell a too-small or missing memory from a true one. Only apply writes it.
- A record whose slip a take-step edit stranded is safe only through the door's run-time check and the staff press's own slip check; staff see the reason on the record, the customer sees the generic refusal.

## Gates (lane)
__G__

## Test it yourself
1. `node --import tsx --test test/unit/hold-edit.test.ts` (__U__ cases, under a minute).
2. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/hold-edit.test.ts` (__P__): the second test strands a slip, refuses the customer, then lets them decide once staff discard it.
3. In Customize, a Job with an approve/decline estimate link and Take at Approved and In progress: add a step "Waiting for parts" with its two actions; it publishes (it was refused before). A change that would let a customer's move leave a take step, or hold or release stock, is refused naming the link and the move (unit test "review B1 ... take steps").

## Decisions (one line each)
- Ruling 3: the run-time door check, not a take-step refusal, because HOLD-WRITERS-1's final record relies on it and it also covers rollbacks.
- B1 reads each new membership on its own, so the sentence says which list the move would join.
- The staff notice is computed when the record page is read, so it needs no migration and no new event type.
- History stores every remembered step; a first hold writes none (ruling 4 of round 1).

```record-claim
__CLAIM__
```
