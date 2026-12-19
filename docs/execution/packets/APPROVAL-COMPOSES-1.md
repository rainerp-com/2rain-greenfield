# APPROVAL-COMPOSES-1 — A record with a staff approval also takes, holds and puts back stock, and only after the approval

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
Packet P1 of `docs/design-notes/SMALLEST-CAPABILITY-SET.md` §4.2 (C4 × lifecycle). Branch `packet/APPROVAL-COMPOSES-1` from `claude/batch-241` `fc2b52794`. CI tier: pending full.
No migration, permission or grant. Kernel, relief, put-back and gate unchanged this round. Critical: approval, stock, posting.
Combined lane: merged `origin/packet/CUSTOM-RESERVATION-SOURCE-1` at `8dc83c4b6` (`d80a76ee3`); both packets' reviews are finished here; that record is updated on this branch too.

## Today, missing, slice (≤20 lines)
- **Exists.** `requireApproval` puts `moveApproval` on a transition; the generic writer consumes the decision in the move's own transaction (X30). `declareLineStock` mints slip, return and draft step; "nothing waiting" and the hold run in that same transaction.
- **Slice.** An approval gates a generic move. `take.inStates`: the steps where Take and Put back work; moves out of them refuse while a slip waits. `lineStockApprovalGate`: take steps and hold moves before the approval must be named (`beforeApproval`). Reader rung 130.
- **Open (not built).** Row 25's receipt side (S08 not met). A Take button hidden outside its steps. Changing a binding after declaration.

## Orchestrator change of approach (owner delegated, round 4) -> built
Four rounds of deriving holds from the lifecycle's shape moved the defect each time. Deleted: `lineStockReleaseStates` (dominance and distance rules), `lineStockReholdMoves` (its approval clause too), `lineStockGateMoves`, and the binding's `hold.reholdMoves`. Built instead (`packages/canonical-model/src/line-stock.ts`):
- **A. Declared, not guessed.** `hold.placeMoves`/`releaseMoves` are exactly what the owner submitted (apply adds nothing; runtime `roleOf` places or releases only on them; the implicit reopen release is gone). The form pre-ticks the release boxes of moves that end the record and moves back to the start as a suggestion; the AI drafter is told to list every release. The card (`lineStockHoldSentence`) lists both lists by label and says no other move holds or releases.
- **B. One invariant, graph search over (state, holding) pairs** (`holdWalk`), refused at apply with a plain sentence and re-checked at compile (`lineStock.hold` / `lineStock.approval`): (i) `lineStockUnheldTakePath`: no way reaches a take step holding nothing; the refusal names the way ("On the way Cancel → Restart, the record reaches Parts used, where Take works, with nothing held…"); (ii) the existing gate, fed only declared hold moves; (iii) `lineStockEndingMoves`: every move into a step no move leaves is a declared release ("Cancel, Invoice end the Repair order…").
- **C. Run time reads the record.** A hold move places only what is missing (unchanged). A decline releases this record's live hold only at a `waitingStates` step (an approval move leaves it, the record can hold there, it is before the approval, and no take step is reachable from it without an approval), reason `Released when the approval was declined`. An `approvedMoves` move (needs an approval, not declared) holds again only when, under the record's row lock, the record has no live hold and such a released hold (`declinePending`); any later declared hold/release move or that approved move settles the decline (reason rewritten; no state moves).
- **Interpretations (decisions).** "Cancel-kind terminal move" = a move into a step no active move leaves (a Finish that ends the record counts: a hold has no use after it). Take steps = the declared `takeIn.states`; with none (allowed only without an approval) the card says "Take works at every step, so it can also take stock before anything is held". `holdingStates` (put-back) = steps held on every way in.

## Review round 4 (4995e34ed) item -> what changed
- **1 (medium) Approve held for a never-declined record.** Rule C: the approval clause is deleted; Approve is an `approvedMoves` move that holds only after a decline. Unit: the reviewer's lifecycle (Submit, Approve, Schedule, Finish, Send back; hold on Schedule) applies, binding places at Schedule only, card names only Schedule. PostgreSQL: a fresh record (Submit holds nothing; its item becomes stocked at Requested, since lines change only at the start) approved through Start holds `[]` and has no released row; the declined-then-approved case still holds 2 and its decline reads settled. Controls `approved-only-after-decline`, `decline-settled`.
- **2 Dominance broke merging branches.** Deleted with rule A. Unit: the reviewer's merge shape (Diagnose, Quote/Cover, two repairs, Abandon, Rediagnose) is refused naming the way "Cancel → Rediagnose → Quote → Repair quoted" and served when Rediagnose holds; Quote and Cover keep the hold.
- **3 Wrong refusal for Take-only before approval.** `draftLineStock` refuses only when a hold exemption is named; unit through `draftLineStock` (`beforeApproval: { take: [Done] }`, no hold) accepted, and a hold exemption with no hold still refused.
- **4 Decline writes no transition row.** Still NOT built: it needs an approval-engine (SECURITY DEFINER) migration, a separate packet.
- **5 Gate reads shape, not the current approval.** Unchanged (gate kept). A declared Reopen out of a step reachable only after the approval into Requested passes the gate; the record then waits holding and a decline there releases (unit, item 5 shape). Send back keeps the hold unless declared a release.
- **6** The round-3 PostgreSQL proof of the gate is replaced: the world declares Resubmit as a hold named before the approval (rule B(i) refuses Reject-released plus an undeclared Resubmit into Start); the never-held guarantee is rule A, proven by case 8.
- **7 Decline at a waiting step, then a non-approval move to an early take step.** Closed: such a step is no longer a waiting step, so the decline keeps the hold (unit, Shortcut shape: `waitingStates` empty).
- **8 Binding minted before this round** (no `waitingStates`/`approvedMoves`, or a stored `reholdMoves`) fails compile or parse; pre-tenant (ADR-0066): re-baseline.
- **9** Unchanged, still listed: put-back re-hold uses the slip line's unit; `held_for_*` writable on supplied reservation forms; a slip discarded by hand says nothing; a binding cannot be redeclared.
- Shapes from reviews r3 and r4, each unit-tested served or refused by name: r3 item 1 (Send back/Reject/Resubmit), r3 item 2 (Cancel from the first step, Revive deeper), rulings (d)/(a) (Review between steps, Resubmit), Cancel + Restart, Pause/Resume, ruling 3 (Start/Finish approvals), r4 items 1, 2, 5, 7.

## Existing tests changed (none weakened)
Every hold declaration in the unit and PostgreSQL worlds now lists its releases (rule A); assertions of the deleted derivation (`reholdMoves`, dominance release lists, "held again" for an undeclared Resubmit) are replaced by the rule on the same shape. PostgreSQL: the rejected record's Resubmit now holds 3 (declared) and a second Reject releases it; the kit's declared Reopen is refused short with the plain hold sentence (no "holds the stock again" suffix, which now marks only an approved move). `record-state-writers` counts the reason-only UPDATE.

## Protected engine guarantees relied on
X30 single state writer, `move_approval_consume`/`_decide` (0119, unchanged); posting kernel stock identity locks and live-reservation check; trust-service receipt replay.

## Controls (`test/evidence/APPROVAL-COMPOSES-1.expected-red.json`, all run red with the official runner)
Rule A: `rule-a-declared-only` (apply adds moves back to the start), `reject-releases` (runtime ignores declared releases). B(i): `cancel-with-reopen-releases` (apply), `unheld-take-compile`, `keeps-between-steps` (walk: undeclared moves release). B(ii): `gate-apply-hold`, `rehold-gate` (compile gate gets no hold moves). B(iii): `ending-declared` (apply), `release-by-dominance` (compile). C: `approved-only-after-decline`, `approved-holds-again`, `decline-settled`, `decline-scoped`, `decline-releases`. Names kept where re-pointed; claims rewritten.

## Gates (lane, at the code head in the claim)
GATES_PLACEHOLDER

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/approval-composes.test.ts` (about 5 minutes, 9 cases).
2. `node --import tsx --test test/unit/approval-composes.test.ts` (rules A-C on every review shape).
3. In Customize: a record with Submit, Approve (needs approval), Schedule, Send back; tick "Hold at Schedule"; the release boxes of moves that end the record are pre-ticked. Untick Cancel: refused naming it. Add a Restart out of Cancelled into Scheduled and tick Cancel: refused naming the way; tick "Hold at Restart": accepted, and the card lists both.

## Decisions (one line each)
- Holds and releases are declared by the owner; the shape only checks them (B) and never adds one.
- A decline's re-hold is tracked on the record's own released rows (reason), not on a new column: no migration.
- The decline transition row needs the approval engine to write trust evidence: a separate packet.

```record-claim
CLAIM_PLACEHOLDER
```
