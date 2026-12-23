# BATCH-262 — who has a unit, the returned unit's circle, rules that ask any fact, and an action that does a list of steps

Status: PARTIAL (join review's faults cured; gates running)
CI tier: pending full
Branch `packet/BATCH-262` from `packet/BATCH-261`. Integrator lane: no new feature. Critical: six migrations, rights to read, locks, stored holds. No permission, grant, role, table beyond BOOKING-EDGES-1's `record_holds`, dependency or AI exception added at the join. Join review: REVISE at `4b62de237` (`reviews/BATCH-262.md` on `origin/claude/review-BATCH-262`), answered below.

## Merges
1. BOOKING-EDGES-1 `adc670d0f`, `c817b71f5`, `e471bc070`. 2. GREEN-TAG-1 `1bfcaa456`, `7724d9f0e`, `d502ccb58`. 3. FACTS-1 `a300525d5`. 4. STEPS-1 `f3ceabec9`, last. BATCH-261 @@261@@.

## Numbers
- **Migrations.** 0263 booking_booked_record, 0264 record_holds; 0265 record_open_clocks (one function for GREEN-TAG-1 and FACTS-1), 0266 opened_record_holds; 0267 progress_remaining_record; 0268 reviewed_booking_steps. No older copy is left. 0266 differs from its piece by the "already open" rule and `record_hold_puts`. Next free: 0269.
- **Readers.** BOOKING_PERIOD_SURFACE 185, MOVE_CONDITION_OPERATION 186, LINKED_STEP_KEEPS_OPERATION 187, OPENED_RECORD_OPERATION 188, OWN_WORK_CONDITION_OPERATION 189, RECORD_FACT_OPERATION 190, LINKED_STEP_LIST_OPERATION 191. Each above the highest of any family before it (184). Next: 192.
- **Snapshots** made again on 268 migrations; the two `attest_booking_approval` stand in the test image's order. Tables 330.
- **Shards.** @@SHARDS@@

## The join review, answered (each red first)
1. **A step that leaves the unit where it is could never be confirmed** (`stillHeld`, `letGo`, `goesOn`). The family is read from the reviewed step (`reviewedFamily`); a test asks every value a review can promise, of every family.
2. **Two records that wait for each other for good** are found wherever the step on the unit stands in the list. The compiler asks it at every compile; nothing live before 262 can hold a list, so no recorded design is judged more strictly.
3. **"Already open" where the opener's own step puts the unit into repair**: the open job gets it as a new job would; has it the unit already, only the opener lets go; has a third record it, the opener keeps it and the page says so.
4. A cancelled record lets go of all it has, whatever its step is about. One order for the key of a due job: before any row, in a step that opens and in a list, as its button takes it.

## Binding notes
- **Approval and exchange.** The approver reads the unit the record has now and what becomes of it; the approval binds both. A step that cannot be done as approved is refused in words (`notAsApproved`). A named approver of a list must be able to read every linked type.
- **After an exchange** every step of a list, the warnings and the conditions are about the unit the record has now; it is asked again under the locks.
- **`doneByOwnStep`** does not count a step that may stay undone. **`keeps`** is read from the step that moves the unit, not from a hand-over over the same link; the owner's answer in Customize is written there too.
- **A step that may stay undone** and takes a unit leaves no hold; one that lets go lets go all the same, and the page says so. Its right is asked in every case.
- **A list and an opened record.** Moves and hand-overs run with the opened record in one transaction. A list that makes a draft or uses the clock is refused beside an opened record, in one sentence of form and compiler: not small, so listed (LIST-AND-RECORD-1).
- **"Cancel, then bill lines"** is refused in the design. Only the button that bills lines is a step, not one that bills what was taken, clocked, credited or collected.
- **SERVICE-DUE-1.** A list that would make the next service while the last is open says so in the review and gives no yes.
- **FACTS-1's walk** is fed the real stored hold (`stepDoes`, `stepOutcome`, `keeps`); retired moves are left out; the rule over many is asked of the change being saved only.
- **Existing line, then header** (ADR-0094 point 9): one order everywhere; BLOCK-GAPS says it.
- **`unnamedTakenTotal`** judges only the change being saved (`!recorded`).

## The general rule, each piece looked at
Asked only of the change being saved: BOOKING-EDGES-1 (`openedStagesProblem`, `undecidedSteps`), FACTS-1 (the walk over many), GREEN-TAG-1 (approval on a line beside editing). STEPS-1 judges every compile, but no list can be live before it.

## Tests changed by a ruling
- FACTS-1: the compiler no longer refuses the walk over many; its orders are saved in turn. `record-wait-truth`: a step that may stay undone does not end the action's own wait (its model counted it).
- STEPS-1 E10b: another person's change saved WHILE the press waits for the lock is refused as well.

## Gates
@@GATES@@

## Controls for GitHub
New: BATCH-262 (21), BOOKING-EDGES-1 (69), FACTS-1 (30), GREEN-TAG-1 (29), STEPS-1 (27). Re-pointed: BILL-TAKEN-1 1, BOOKING-1 1, BUILTIN-LINKS-2 1, CANCEL-EFFECTS-1 2, G19-CLASS-RESERVATION 1, HOLD-EDIT-1 1, LINKED-MOVE-REDO-1 2, LINKED-STEP-MOVE-2 2, MERGE-RECORDS-1 5, ONE-DOOR-1 1, OWNER-DEPOSIT-1 1, P2P-2 1, PART-FOR-JOB-1 1, X14-CUSTOMER-LINKS-S3 7; and `hold-identity-locks` (CUSTOM-RESERVATION-SOURCE-1), whose line moved.
@@RED@@

## Listed
- LIST-AND-RECORD-1 (above). Two approved jobs on one unit whose approved ends would both leave it: take the approval off one. A linked move with its own approval after a step that raised that record's revision offers a yes and then says that it needs approval (STEPS-1). A request repeated after the taken-over job was closed could make a new one: the first left no receipt.

## Not verified
@@NOT@@

## For the owner, two sentences each
- **Who has a unit.** A unit that two jobs work on is free only when both have let it go, and the page says who still has it. An action can wait for a booking or warn of one.
- **Back, checked, repaired, free.** A returned unit opens its check by itself, a failed check opens the repair, and nobody can book it in between. If a job is open already, that one gets the unit and no second is made.
- **Rules that ask.** An action can wait for the job's own parts, clocks, amounts and visits, or only warn. Two rules that would block each other for good are refused when you save them.
- **One press, several steps.** One action can now do up to four steps, for example send the visit out, start the job and draft the bill. All of it happens or nothing, except a step you allow to stay undone.

## Test it yourself
1. Take one unit into repair on two jobs, finish the first: the page says that the second still has it; finish that one and it is free.
2. Return a rented unit, answer the check with a failure: a repair opens and the unit cannot be booked until it is done.
3. Customize, "A move also does a step": add two steps to one action, publish, press it and read the numbered list before you confirm.
