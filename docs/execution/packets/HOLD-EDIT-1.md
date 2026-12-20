# HOLD-EDIT-1 — An owner changes how an existing record type takes and holds stock

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
Branch `packet/HOLD-EDIT-1` from `packet/MOVE-KIND-1` `d6c05f6cb`, `origin/claude/batch-246b` merged in (`855e9dfa`). No migration, permission, grant, runtime, serializer or kernel change. Reader rung 139 taken (provisional; operation family). Critical: stock (apply and compile only). Shard `postgres-153` (provisional; measured __PGTIME__; touches `.github/workflows/ci.yml`, so a Critical read is owed before queueing).
CI tier: pending full

## Today, missing, slice (≤20 lines)
- **Exists.** A "Lines take stock" binding (`canonical-model/src/line-stock.ts` `LineStockBinding`) was written once by `declareLineStock`; compile, activation and load re-derive every derived fact (`lineStockDeclarationProblem`). `extendLifecycle` never touched it: (a) a new move on a type with take steps failed compile (APPROVAL-COMPOSES-1 follow-up i); (b) MOVE-KIND-1 M3 could not add the hold it needed; (c) `rederiveHoldsForMeanings` dropped attributes it did not know.
- **Slice (widened kind).** `extendLifecycle.stock: { lines, moves?: [{action, does: holds|releases|leaves}], takeIn?, beforeApproval? }`, by label. `apply/line-stock-edit.ts` `redeclareLineStock` runs after every `extendLifecycle` on a stock-taking type and derives `reopenMoves`, `takeIn.leaveMoves`, the hold facts and `beforeApproval` with the fresh-declaration functions, under the same rules. Form "How <record> holds stock" (`lineStockEditForms`), catalog `lineStockEditTargets`, drafter `draftLineStockEdit`, card `lineStockChangeSentences`; AI drafter through the same member (parity row `screen editLineStock`).
- **Follow-ups (not built).** (i) "Record part costs in each Job's profit" (attributes are kept, a loss is refused). (ii) Take at every step again (refused with a sentence). (iii) **HOLD-REMOVE**: removing a hold, with a run time that keeps releasing and relieving holds placed under the old rule (refused today). (iv) **Merge owed**: `customerDecisionStaffOnly` is copied verbatim from `origin/packet/HOLD-WRITERS-1` `05d7bd85` (same text, same place); that packet's compile and link-form refusals land with it.

## Records in flight
Publishing moves no stock; a record keeps what it holds until its next move, which follows the binding live then; a pending approval does not carry across the publish (bound to the release), so the move is approved again and follows the new rule (card: `HOLD_EDIT_SENTENCES.inFlightCard`). The binding remembers where records may stand (`hold.inFlight`, below), and a change that lets any of them reach a take step with nothing held is refused naming the step and the way (`HOLD_EDIT_SENTENCES.inFlight`).

## Review fixes (review of `41557f6a1`) — item → what changed
- **H1** (hold removed, stock reserved for ever): an edit leaving an existing hold with no hold move is refused by name (`HOLD_EDIT_SENTENCES.holdRemoved`) in apply (so in compile) and on the form (`draftLineStockEdit`). The unit case that pinned the drop is now that refusal (apply, compile, form); the Take-everywhere case says so; HOLD-REMOVE listed. Controls `hold-edit-hold-removed`; `hold-edit-drops-unnamed-hold` kills re-measured.
- **H2** (in-flight check one step deep): owner ruling 3, the fuller fix. `hold.inFlight {held, unheld, declined}` in the strict schema: the steps a record may stand at, accumulated over every edit (walk from the rule before the member + what the binding remembers, forward under the new rule), written only when it exceeds what a new record reaches (absent = unchanged bytes), never by the owner, form or AI drafter. The walk follows rule C: at a waiting step a declined decline-move releases, an approved move holds again (`holdWalk(..., ruleC)`, `LINE_STOCK_DECLINED_PREFIX`). Compile and load: `lineStockInFlightProblem` (known steps, sorted, contains the fresh walk and more, rule B(i) again from every remembered step; reason `lineStock.holdInFlight`). Reader rung 139 (`LINE_STOCK_HOLD_HISTORY_OPERATION_READER`): an older runtime's strict parse would refuse the binding. Tests: two members in one draft (apply + compile), two publishes (apply, compile on a hand-written binding, and on PostgreSQL), a declined approval then a new unapproved way to a take step. Controls `hold-edit-memory-written`, `-memory-read`, `-declined-walk`, `-compile-memory`, `-memory-written-postgres`.
- **M1** (stale form): the form posts the take steps and approval names it showed (`take_shown`, `shown_take:`, `shown_take_early:`, `shown_hold_early:`); an untouched answer is not sent; one the owner changed while someone else changed it is refused, "Someone changed this since you opened it: …" (`HOLD_EDIT_SENTENCES.stale`); a move changed by both too. Controls `hold-edit-stale-take-steps`, `-stale-move`.
- **M2** (first hold, owner ruling 4): allowed; the card and the form preview say records already past the hold move take without a hold until they pass it again (`HOLD_EDIT_SENTENCES.firstHold`). Unit test.
- **M3** (shard 113 taken): renumbered to 153 after batch-246b's 152 (ci.yml matrix and step, package.json, run-matrix.sh, producers, lock test, file header with the measured estimate).
- **M4** (HOLD-WRITERS-1): `redeclareLineStock` refuses a new binding that names a customer-decided move (`customerDecisionStaffOnly(...) === 'stock'`, sentence `CUSTOMER_DECISION_STOCK_REFUSAL`). Unit test; control `hold-edit-customer-decision`.
- **L1 / ruling 7**: `hold-edit-new-record-unheld-take` gains a victim where rule B(i) is the only guard (first hold, no in-flight check): its mutant now admits the take (`+ 'applied'`).
- **L2**: moves are spoken of on the card only when a hold exists before or after. **L3**: an empty take list reads "every step". **L4**: a cancelling move named `leaves` is refused (`cancelsReleases`). **L6** (label clash): "Take before the approval at: …" and "Holds before the approval on: …" compared and printed apart. **L7**: unticking every take step is refused (`takeEverywhere`). Tests for each.
- **L5** (labels resolve to the first match): unchanged, pre-existing convention. **L8** (`futureFact` refused by the strict schema at compile): unchanged; the preservation code protects fields a later schema adds; the attribute-loss control now also runs on a real derived group (`beforeApproval.futureNote`).
- `hold-edit-attribute-dropped-silently` re-pointed at the surviving loss path (approval names dropped from a hand-written stale binding). `move-kind.test.ts` "an existing move gains the kind": compares the derived hold as before and pins the remembered steps exactly (a record declined at Requested, one at Withdrawn still holding); not weakened.

## Gates (lane, final head)
__GATES__

## Test it yourself
1. `node --import tsx --test test/unit/hold-edit.test.ts` (22 cases, about a minute).
2. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/hold-edit.test.ts` (about 9 minutes; the new subtest refuses "Start leaves" after "Submit holds" was published).
3. In Customize, a Repair order with Requested (Submit, Start) whose lines hold at Parts used and Start: open "How Repair order holds stock", set Submit to "holds stock", review and publish. Open it again and set Start to "leaves held stock as it is": refused, naming a Repair order already at Requested. Set Parts used and Start both to "leaves": refused, the hold cannot be removed yet.

## Decisions (one line each)
- History stores every remembered step (not only the extra ones), so compile can check it contains the fresh walk; absent when equal.
- The decline walk keeps "released by a declined approval" as its own state so an approved move holds again, as the run time does; collapsing it into "unheld" would refuse ordinary edits on approval lifecycles.
- A first hold writes no history (owner ruling 4): records past it take unheld, said on the card.
- `releaseWithoutHold` is checked before `holdRemoved`, so its existing assertion stands.

```record-claim
__CLAIM__
```
