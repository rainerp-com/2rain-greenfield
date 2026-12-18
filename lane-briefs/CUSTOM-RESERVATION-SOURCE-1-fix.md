FIX LANE CUSTOM-RESERVATION-SOURCE-1. Continue branch packet/CUSTOM-RESERVATION-SOURCE-1 from its current tip (git fetch origin; git switch packet/CUSTOM-RESERVATION-SOURCE-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/L11.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR RULINGS (owner delegated; record as taken, replacing 'relief at prepare'): (1) a hold is relieved only when the stock is actually TAKEN (posted), never when a slip is prepared: while a slip is open the stock stays held for that record so no second record can hold it; (2) a discarded or expired slip leaves the hold in place (or restores it), with a visible message; (3) Cancel and every terminal state release the hold, written as a transition row; every release writes a transition row. Add a real concurrency test (two sessions holding the last units) whose control removes the locks and goes red; replace the 'double release' control with one that really double-releases. Correct the record: it touches fulfillment-lifecycle.ts and the generic write path, which is Critical.

===== REVIEW =====
VERDICT: REVISE 68be40842243ecc48cb5801bb156d1cdd8db9a18

Reviewed: origin/packet/CUSTOM-RESERVATION-SOURCE-1 at 68be40842243ecc48cb5801bb156d1cdd8db9a18, diff from merge-base 3071170a5acda7a1bd0b53bcec4081c6be1a32cc (as expected). Brief: lane-briefs/L11.md. Read-only review by reading the code; nothing was executed. No migration file and no GRANT/REVOKE/SECURITY DEFINER/search_path line in the diff. Reader rung claimed: LINE_STOCK_HOLD_OPERATION_READER = 127 (renumbered at integration). Storage effect with no migration file: `reservation_order_line` becomes nullable and two text columns are added to the supplied reservation table through the compiled release.

You are the fix lane. You have not seen this review. Fix the silent defects below on the same branch, add the controls named, keep everything else as is. Line numbers are of the tip above.

## Silent defects

### 1. (medium-high) The hold is dropped when a slip is PREPARED, not when stock is taken, and is never put back
Files: packages/postgres-provider/src/line-stock-draft.ts:528-542 (calls `relieveLineStockHolds` before the slip is even Ready); packages/postgres-provider/src/line-stock-hold.ts:784-820 (releases the holds); line-stock-hold.ts:479-507 `freeAt` (on hand less reservations only; a Ready slip is not counted); line-stock-draft.ts:260-317 (stale Ready slips are discarded automatically on a later day).

Scenario A (stock promised twice). 10 on hand. Job A moves to its hold step: holds 10. Someone presses Take on A: the slip is Ready for 10 and A's hold is now Released. Before the slip is confirmed, customer order B confirms for 10: `freeAt` = 10 - 0, so B holds 10. Both records now show the same 10 as theirs. A's slip then fails at confirmation with FULFILLMENT_RESERVATION_SHORTAGE: the record that held first loses, the later one wins. Nothing warned anyone when B was accepted.

Scenario B (hold silently gone). Job A holds 10, Take prepares a slip (hold Released). The slip is discarded by a person, or automatically the next business day by the stale-slip step. A is still in its held state, its lines are outstanding again, and it holds nothing. No refusal, no message; anyone may now hold or take that stock. The same happens after a put-back: the returned quantity is outstanding again and unheld.

The packet record lists this as a decision ("between prepare and confirm the slipped quantity is not held"). It contradicts the claim "released or consumed exactly once" and the brief ("shipping/consuming it releases the reservation"): preparing is not consuming.

Fix expected (pick one, state which):
- (preferred) Keep the hold live while the slip is Ready and relieve it in the same transaction that confirms (posts) the slip, by the quantity actually posted. The kernel's live-reservation check (inventory-posting-service.ts ~4743-4795) must then treat the record's own hold of the slipped line as relief, the way it already does for a shipment's selected reservation. That touches a critical path: say so in the record and keep the edit minimal; or
- keep relief at prepare, but (a) make `freeAt` and the first-party `reserve()` shortage check subtract every Ready slip line at the identity, and (b) on every slip discard (manual and the stale-slip discard) and on a confirmed put-back, re-place the hold for the line under the stock identity locks, refusing the discard if it cannot. 
Add a PostgreSQL test for both scenarios and one expected-red control that removes the new protection and reds scenario A with B's hold wrongly accepted.

### 2. (medium) "Never over-reserve under concurrency" has no test and no control
Files: line-stock-hold.ts:509-529, 676-701; module-runtime-interpreter.ts:2936-2959. By reading, the order is sound (stock identity advisory locks, then the record row lock, then fresh READ COMMITTED reads; the first-party `reserve()` and the kernel take the same locks). But test/postgres/line-stock-hold.test.ts runs every move sequentially, and the record itself lists "two concurrent hold moves on one stock identity" as not verified. Removing both `lockIdentities` calls today reds nothing.
Fix expected: a PostgreSQL test that fires two hold moves of two different records for the same item and place concurrently (4 free, each needs 3; exactly one succeeds, total live held <= free), repeated enough to be deterministic (e.g. hold the first transaction open with a second client holding the identity lock), plus an expected-red control that removes the identity locks in `applyLineStockHold` and reds that test with both holds accepted. Also one hold move racing a first-party `reservation_reserve` on the same identity.

### 3. (medium-low) Releasing a hold changes a record's state with no transition occurrence
Files: line-stock-hold.ts:394-408 (`releaseHold`) and 646-672 (release move). Both UPDATE the reservation's state Active -> Released directly and never call `recordTransitions` (packages/postgres-provider/src/record-creation-occurrences.ts); `insertHold` does call `recordCreations`. A workflow subscribed to "reservation released" (recordTransitioned) never fires for a hold, and the hold's release leaves no row of its own. Scenario: owner builds "notify purchasing when a reservation is released"; cancelling a customer order releases its hold and nothing is sent. Fix: call `recordTransitions` after each release UPDATE (use RETURNING company), and check test/architecture/record-state-writers.test.ts and record-creation-writers.test.ts admit the new writer.

### 4. (low) First-party Release can release a hold behind the record's back
fulfillment-lifecycle.ts:468-553 `release()` has no order-line check (only `reserve()` got one, :254-260). A person with the supplied reservation-release permission can release a hold row (after giving it a reason); the record stays in its held state with nothing held and its lines become editable. Either refuse a row with no order line there too, or state in the record that this is the intended manual release. The record lists the sibling case (reserve route refusing a hold) as not verified: add both as PostgreSQL assertions.

### 5. (low) A hold can outlive its record's life
packages/canonical-model/src/line-stock.ts:441-471 and packages/customization/src/apply/line-stock.ts:240-252 accept any `releaseOn`, including none. An owner who ticks "Hold at Confirm" and nothing else gets orders whose Cancel or Close keeps the stock held forever (only a reopen releases; archive is refused while held). The approval sentence does say what releases, so this announces itself at approval, but nothing at run time does. Expected: at draft/preview, name every move into a state with no way back to a hold or release move that is not in `releaseOn` ("Cancel and Close will keep the stock held"), or default-tick them. Owner ruling may be needed; say what you chose.

### 6. (low) Holds keep the place read at hold time
With `location.on: 'header'`, a header update is not a "lines" write (roleOf, line-stock-hold.ts:139-163), so the take-from location can change while held. The hold stays at the old place, the slip takes from the new place, and prepare releases the old-place hold. Nothing wrong is posted (the kernel guards the new place), but the new place was never held. Refuse a header location change while live holds exist, same sentence as for lines.

### 7. (low) Item join carries no company or tenant predicate
line-stock-hold.ts:250-251 joins the item on record ID alone (the same shape exists in line-stock-draft.ts:387-388, pre-existing). This codebase allows a record ID to be reused across companies; if an item ID exists in two companies the line row doubles and the place loop (which reads `holds` once before the loop, :724) would hold the line twice. Add the tenant/company predicate the item storage supports, or dedupe by line ID.

## Announce-themselves issues (one line each)
- Older storage keeps `reservation_order_line` NOT NULL (fulfillment.ts 'either'): a hold insert there fails with a NOT NULL violation rather than a plain refusal; the rung 127 floor should prevent it, state that.
- Reservation number (line-stock-hold.ts:443) can collide on equal label + line number + 8-hex line-ID head across records: unique violation, loud.
- If lines change between the pre-request-key lock read and the record lock, identity locks are taken out of sorted order: possible deadlock, aborted loudly by PostgreSQL.
- `held_for_record`/`held_for_line` are ordinary selected fields on the supplied reservation create/update (definition.ts:1515-1516); the engine ignores rows with an order line and Draft rows, so no hold can be forged, but the fields should be read-only on those forms.
- A first-party reservation can now be created with no order line (relation no longer required, definition.ts:880-883); `reserve()` refuses it later.
- The supplied reservation list/workspace shows holds with an empty order line and raw record/line IDs in the two new columns.
- Changing or removing the hold moves of an existing block is not built (listed follow-up); make sure a re-declaration without `hold` is refused while live holds exist, or they are orphaned.
- Record says "Critical paths touched: none"; it edits fulfillment-lifecycle.ts, fulfillment.ts and the generic write path in module-runtime-interpreter.ts, and changes the supplied sales definition's storage. State that for the integrator.

## Controls
- `hold-never-over-free`: genuine.
- `hold-released-on-cancel`: genuine.
- `hold-release-own-record-once`: genuine for "releases only its own record's holds". It is NOT a double-release control, though the record maps it to "double release": the protection against releasing twice is the state filter `AND ${cols.state} = ANY($7::text[])` (line-stock-hold.ts:651 and :398), which no control removes and no test exercises (no test releases the same record twice or checks the released row's revision stays put on a second release). Add that control and a test (cancel, reopen-style second release move, assert revision and coverage unchanged).
- `hold-company-stock-only`: genuine for the on-hand read only. Nothing controls the company predicate on the reservation side (`liveHolds`, the release UPDATE): add a control that drops `${cols.company} = $3` from the release UPDATE and a test where two companies' records share a record ID or where company B's release must not touch company A's hold.
- Missing entirely: concurrency (defect 2) and the prepare/confirm window (defect 1).

## Weakened tests / limits
None found. test/unit/sales-definition.test.ts field pin 105 -> 107 matches the two added fields; goldens change with the release; test/helpers/line-stock-world.ts is additive.

## Generic?
Yes: an optional `hold` on the existing `declareLineStock` change and `lineStock/v1` binding, no new change kind, same member builder for the visual form and the AI drafter, proven on two unrelated owner-built records, same reservation and coverage rows as first-party reservations. No industry term in runtime code. Limits: only records already declared "Lines take stock" with the button take; unit must equal the item's base unit (refused otherwise, no conversion); hold moves fixed at declaration.

## Framing
The template's question list did not steer the main finding; defect 1 comes from the brief's own wording (consume releases) against the lane's recorded decision.
