# APPROVAL-COMPOSES-1 — A record with a staff approval also takes, holds and puts back stock, and only after the approval

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
Packet P1 of `docs/design-notes/SMALLEST-CAPABILITY-SET.md` §4.2 (C4 × lifecycle). Branch `packet/APPROVAL-COMPOSES-1` from `claude/batch-241` `fc2b52794`. CI tier: pending full.
No migration, permission or grant. The tree changes the posting kernel (`inventory-posting-service.ts`: CUSTOM-RESERVATION-SOURCE-1's relief and the put-back re-hold, earlier rounds; nothing this round). Critical: approval, stock, posting.
Combined lane: merged `origin/packet/CUSTOM-RESERVATION-SOURCE-1` at `8dc83c4b6` (`d80a76ee3`); both packets' reviews are finished here; that record is updated on this branch too.

## Today, missing, slice (≤20 lines)
- **Exists.** `requireApproval` puts `moveApproval` on a transition; the generic writer consumes the decision in the move's own transaction (X30). `declareLineStock` mints slip, return and draft step; "nothing waiting" and the hold run in that same transaction.
- **Slice.** An approval gates a generic move, so it is not a "mover". `take.inStates`: the steps in which Take and Put back work; every move out of them refuses while a slip waits (`takeIn.leaveMoves`, exact at compile). `lineStockApprovalGate`: a state is after approval when every way in crosses an approved move; drives the form mark, sentence, apply, and compile against `host.beforeApproval`. Reader rung 130.
- **Open (not built).** Row 25's receipt side (S08 not met). A Take button hidden outside its steps. Changing a binding after declaration.

## Review round 3 (b9b975c6d) item -> what changed
- **1 (medium) Resubmit held for a never-approved record.** `lineStockGateMoves` = hold moves + every derived move that holds again; apply (`approvalGateProblem`, `beforeApprovalBinding`), compile (`lineStockDeclarationProblem`) and the form's gate use it, so a Resubmit from a step reached without the approval is refused ("The hold on Resubmit would run before the approval…") unless the owner names it in `beforeApproval.hold`; then the card says "Stock can be held before approval on move Resubmit" (`lineStockTakeInSentence` takes the named moves). Way out for an owner who does not want it to hold: tick Resubmit under "release" (`releaseOn`); a move named as a release never holds again. The form already offers both boxes for it. Unit: the reviewer's exact lifecycle (clean without Resubmit, refused with it, accepted when named, compile refuses the binding without the exemption, the way out holds nothing). PostgreSQL: the world gains Resubmit (released on), and a never-approved record submitted, rejected and resubmitted holds nothing. Control `approval-composes-rehold-gate` (unit: apply accepts the unnamed Resubmit). Its PostgreSQL half cannot be a control: with the gate in place the unnamed shape cannot be published, so the published world necessarily uses the way out.
  The (d)/(a) unit case now names Resubmit too (it held again from a step reached without the approval) and asserts first that leaving it unnamed is refused.
- **2 (low–medium) Cancel did not release when the Reopen landed deeper.** `lineStockReleaseStates` no longer measures distance from the start. Rule (one sentence): a state other than the start is a release state when no active move out of it leads on, and a move leads on when the record can never come back from its target, or when every way from the start to its target passes through that state. Cancelled -> Confirmed (Confirmed also reachable without Cancelled) is a way back wherever Cancel is pressed from; Requested -> Under review (reached only through Requested) leads on, so ruling (d) holds. Unit: the reviewer's Draft/Quoted/Confirmed shape gives Cancel, Drop, Withdraw in `releaseMoves` and Revive in `reholdMoves`. Both earlier controls re-pointed at the new line and still red for their own reasons; new control `approval-composes-release-by-dominance` (puts the distance rule back; the shape keeps its stock).
  Boundary, said on the card: the card lists every move that releases by name. A step whose only exit leads somewhere reachable only through it (Cancelled -> Refunded with no way back) is not a release step; its exit releases, and the owner can tick Cancel as a release. No rule from the shape alone tells that apart from Shipped -> Invoiced, so it is not refused at draft.
- **3 Decline release writes no transition row.** Ruling 3 asked for it; NOT DONE. `record_transitions` refuses outside a governed write, and a decision (`move_approval_decide`, 0119) writes no trust invocation, change document, event or outbox row to seal the occurrence. Writing one needs a new SECURITY DEFINER migration on the approval engine. That is out of scope for a small last round, so it stays listed for the owner. The test still pins `transitions: []`.
- **4 Decline released any declined approval's hold.** Narrowed (ruling 3): `hold.waitingStates` (derived, compile-exact) = holding steps reachable without an approval; a decline releases only a record at one of them (and not at a take step). PostgreSQL: approved, Check to a later non-take step, a second approval (Finish) declined: still holds 1, no released row. Control `approval-composes-decline-scoped`.
- **5 Not held again when approved later.** Ruling 3: a move that needs an approval, from a holding step into a holding step, holds again (`lineStockReholdMoves`; a record still holding tops up nothing; short stock refuses in plain words naming the item and line). PostgreSQL: declined Start, re-approved, Start holds 2 again. Control `approval-composes-approved-holds-again`. Card: "when the record is approved later, the approved move holds again and is refused in plain words when the stock is short."
- **6 Put-back wording.** "…are held for this record again while it still needs them." (notice and card).
- **7 Reopen refused when short.** Kept as built (ruling 4).
- **8 Distance over all transitions, moves over active ones.** Ways in and ways back count every transition (more counted only adds release states, so no hold is kept by a move nobody can run); moves out are the active ones. Said in the code.
- **9, 10** unchanged, still listed: put-back re-hold uses the slip line's unit; `held_for_*` writable on supplied reservation forms; a slip discarded by hand says nothing; a binding cannot be redeclared.
- Rung: `hold.reholdMoves`, `hold.holdingStates` and the new `hold.waitingStates` are optional members of `lineStock/v1` covered by the hold rung `LINE_STOCK_HOLD_OPERATION_READER` (129), which is unreleased in this batch; pre-tenant (ADR-0066), so no older reader meets them.
- Drift found and fixed: control `lsk-c6-reopen-unguarded` (PARTS-FROM-STOCK-1 manifest) no longer named live text after this packet's take-in guard (`leave ||`); re-pointed, same mutation.

## Orchestrator rulings this round -> built
1. Every move that holds again passes the same approval gate (item 1). Send back keeps the hold and holds nothing new; it starts from a step after the approval, so the gate passes it.
2. Cancel always releases: dominance rule (item 2); boundary stated above.
3. Decline: scoped to the record's waiting step (item 4) and held again on later approval (item 5); the transition row is not done (item 3).
4. Reopen refused when short: kept. 5. Pause releases on entry, Resume holds again: kept; the card now says "Every step the record can only go back from releases, a pause too" (unit case).

## Earlier rounds (a1dd13e4c, 8dc83c4b6 reviews)
All earlier items stay fixed as recorded at `b9b975c6d` (old engine, dead boxes, release sentence, the hold half of the gate, rulings a–d, kernel relief and put-back).

## Protected engine guarantees relied on
X30 single state writer, `move_approval_consume`/`_decide` (0119, unchanged); posting kernel stock identity locks and live-reservation check; trust-service receipt replay.

## Controls (`test/evidence/APPROVAL-COMPOSES-1.expected-red.json`, all run red with the official runner)
Earlier 13 kept (prefix `approval-composes-`); `keeps-between-steps` and `cancel-with-reopen-releases` re-pointed. New: `rehold-gate`, `release-by-dominance`, `decline-scoped`, `approved-holds-again`.

## Gates (lane, at the code head in the claim)
Code head `7c08ba256` (the record commit follows it and changes only the two records). Typecheck clean (`NODE_OPTIONS=--max-old-space-size=5120`); ESLint and Prettier clean on every touched file; `regen-shared --check` current.
Unit: 380/380 across 15 files (approval-composes 16/16, line-stock-hold 4, line-stock-customize 23, reservation-source 6, customize-forms 32, handyman 55, rental 57, item-flow 10, fab-gaps-3-s1 11, customization-upgrade 105, AI drafts 17 + 21 + 11, record-state-writers 10, record-creation-writers 2). `customization.test.ts` 68/78: the same 10 fail at `b9b975c6d` without this round (not this packet).
PostgreSQL: `approval-composes` 9/9 (8 cases), `line-stock-hold` 8/8, `line-stock-hold-window` 11/11, `line-stock` 14 passing (inside the c6 control's restored run).
Expected-red, official runner: all 17 entries of this manifest red as declared and restored (8 unit, 9 PostgreSQL), plus `hold-put-back-held-again` and `lsk-c6-reopen-unguarded`; `validate` OK (3920 entries). `revoked-approver` gained two measured knock-on kills (JOB-P, requester case). The other 12 reservation controls were not re-run; their files pass and their lines are unchanged.
Not run: full CI, browser suites, `repository-hygiene` matrix lock.

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/approval-composes.test.ts` (about 5 minutes, 8 cases).
2. `node --import tsx --test test/unit/approval-composes.test.ts` (16 cases).
3. In Customize: a record with Submit (Open -> Requested), Approve (needs approval), Send back, Reject and Resubmit; hold on Approve. Apply names Resubmit; tick it under release (or allow it before the approval) and apply again.

## Decisions (one line each)
- Release steps come from the lifecycle's shape (dominance), not labels or colours; the card names every releasing move.
- The decline transition row needs the approval engine to write trust evidence: left for the owner rather than built in the last round.
- The gate's PostgreSQL proof uses the way out, because the unnamed shape cannot be published.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"APPROVAL-COMPOSES-1","base":"b9b975c6de9bc731cbe55c7dffdb5bf08122c206","head":"7c08ba256760a8fef89427cbfd75230c0451f3cc","changedPaths":["apps/web/src/customize-screen.ts","packages/canonical-model/src/line-stock.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/apply/line-stock.ts","packages/customization/src/line-stock-draft.ts","packages/postgres-provider/src/line-stock-draft.ts","packages/postgres-provider/src/line-stock-hold.ts","test/evidence/APPROVAL-COMPOSES-1.expected-red.json","test/evidence/PARTS-FROM-STOCK-1.expected-red.json","test/postgres/approval-composes.test.ts","test/unit/approval-composes.test.ts"],"symbols":[{"path":"packages/canonical-model/src/line-stock.ts","name":"lineStockReleaseStates"},{"path":"packages/canonical-model/src/line-stock.ts","name":"lineStockReholdMoves"},{"path":"packages/canonical-model/src/line-stock.ts","name":"lineStockGateMoves"},{"path":"packages/canonical-model/src/line-stock.ts","name":"lineStockWaitingStates"},{"path":"packages/canonical-model/src/line-stock.ts","name":"lineStockDeclarationProblem"},{"path":"packages/postgres-provider/src/line-stock-hold.ts","name":"releaseLineStockHoldsOnDecline"},{"path":"packages/customization/src/line-stock-draft.ts","name":"lineStockTakeInSentence"}]}
```
