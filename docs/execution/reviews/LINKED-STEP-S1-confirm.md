**FIX** — narrow round 2. No silent-harm path found: no hand-over without a person's reviewed confirmation, no half commit, no wrong booking, unit, company or revision. Two user-facing sentences contradict the rulings they were written for, and two of the new doors have dead ends. Nothing was run; this is from reading `18cf25ce7` against `137b4f987`, plus the two CI runs' metadata.

## Production defects

1. **The imported-booking sentence tells the person to do something the engine refuses (ruling 1, low).**
   - `apps/web/src/linked-step-review.ts:48` ends "Record the hand-over on the visit first."
   - Hand over on an `inUse` booking raises `booking.invalidStart` (`0059_booking_fulfilment.sql:435`, same in `0062:68`, `0088:516`).
   - Scenario: a rental imported in use, and its delivery is opened to Complete. The page refuses correctly with no token, the person follows the advice, and it is refused again. The delivery can never be completed while that booking is out.
   - Fix: reword to what is true (it cannot be completed from here until the unit is returned, or whatever the owner rules).

2. **B's block is not generic on the already-out line, and can lose "who" (ruling 2, low).**
   - `linked-step-review.ts:102` hard-codes "completed": a move called Dispatch on B's page reads "Delivery D-33 completed on …".
   - `:99` drops "by …" when the hand-over person has no staff display name; the review line falls back to "you", the run line to nothing.
   - T1 would pass with no name: its regex is `Handed over[^<]* at` and it only asserts `'viewerName' in` the line.
   - Fix: use the move's own label, and give a fallback for who.

3. **The composed-action door skips the action's own gates and always posts the page's record (ruling 6, low).**
   - `apps/web/src/surface-composition.ts:452-479` builds doors outside `applicable()` (`:784-793`), so conditions and row selection are ignored.
   - `:1836` posts `data.record.recordId` and its revision, whatever the step's bindings name (steps can bind a row or an earlier step's result, `:3273-3300`).
   - Scenario A: the action's condition fails (delivery already Completed). The door still shows, the review offers Confirm, and confirm fails on the delivery's own state.
   - Scenario B: the linked move is bound to a row or a child type. The door posts the page record, so it does not act on that row; I expect an unsupported-operation refusal but did not trace it.
   - Scenario C: a multi-step action. "Review <action label>" does only the linked move; the other steps are dropped without a word.
   - No wrong hand-over is possible: the review still names B and the unit and needs a confirm.
   - Only the board door has a test; the composed and after-save doors have none.

4. **Move arguments now sit in the token, which is capped at 4096 on verify only (ruling 5, low, conditional).**
   - `packages/runtime/src/semantic-operation-gateway.ts:1161-1166` puts the posted values in the reviewed input; `:888` refuses any token over 4096.
   - Scenario: a linked move with a long text or address argument. The review issues a token, and confirm returns "confirmation required" every time.
   - I did not confirm that the record page renders argument inputs for a move at all; the ordinary path sends none (`surface-runtime.ts:4306-4308`). If it does not, this is unreachable today.
   - The page half of fix 5 has no test: T1 asserts the input has exactly three keys.

## Rulings

| # | Ruling | Result |
| --- | --- | --- |
| 1 | Imported in-use booking refused at review, no token | Met (`linked-step-runner.ts:124-127`, `:318`; T19). The confirm side also refuses, as `stale`. Sentence wrong: defect 1. |
| 2 | Recorded and shown on both records | Met with defect 2. A's change document carries the step (`module-runtime-interpreter.ts:2405-2422`, `:5151-5179`; T1). B's block is generic by catalog and authorised by B's own owner read (`0131:152-181`). The review line names who, the unit and B. |
| 3 | Join-writer refusals go to re-review | Met (`runner.ts:590-618`, `:245`). The Return-race test is a scripted client, not a real concurrent Return. |
| 4 | Channel allow-list, checked on confirm | Met. Review: `gateway.ts:1145`. Confirm: `runner.ts:368`, before the attest. SYSTEM is refused on both (T12, unit). |
| 5 | Arguments in reviewed input; admission refuses link writers | Met by reading (`linked-step-admission.ts:76-89`), with defect 4. |
| 6 | Doors link to the review | Board and after-save met by reading; composed has defect 3. |

All 12 controls were killed as declared in run 48131625987, which checked out `ac5b448db`. `atomic`, `no-time` and `permission-on-b` now die on their stated assertions (`test/postgres/linked-step.test.ts:548-552`, `:343-347`, `:683-712`).

## What the fixes did not break

- **Reviewed confirmation.** The channel check runs before the token verify and the attest. Reviewed values still come only from the verified token.
- **Half commit.** The step still runs in A's transaction after the module-role scope closes. The change-document entry is added to the command before the receipt is written (`interpreter.ts:2453`). Every refusal still raises.
- **Grants.** No new grant writer and no change to keys. A grant attested before a later refusal stays unconsumed, as accepted last round; nothing is consumed twice.
- **Locks.** No new locks. `linked_step_runs_for` is a read; it no longer calls the state read.
- **What B's line discloses about A.** The rendered line gives A's type label, that it moved and when, and who handed over. A's name appears only through the viewer's own read of A, otherwise "you cannot see". Raw ids for A stay in the gateway return, which has one caller.
- **Not checked.** Whether a reader of A without read on B should see `handedOverBy` and `handedOverAt` in A's change document. No page in `apps/web/src` reads change documents, so A's side is recorded but not displayed on any page.

## Hygiene

- No line `CI tier: pending quick|full` anywhere in the tree.
- Line 4 points at run 48131621420: success on `ac5b448db`, shard 68 included. The tip adds only the record.
- 0131 is still the top migration after the merge of main.
- UUIDs are fixture-style, except `4a246fae-1ffc-558b-aaa2-69e64a51a559` at `test/unit/linked-step.test.ts:574`, a derived v5 expectation.

## Nits

- Record Claims 4 and 7 still describe the deny-list and "drop the move".
- "from Delivery you cannot see." reads badly (`surface-runtime.ts:6255`).
- T19 fakes the import by nulling `before_fact`; no test goes through `recordExisting`.
- T1 calls `linkedStepRunsSection` directly; no test renders B's page.
- T15 (cross-company link) is still owed, as the record says.
