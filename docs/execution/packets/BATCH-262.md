# BATCH-262 — who has a unit, the returned unit's circle, rules that ask any fact, and an action that does a list of steps

Status: BUILT (all pieces joined; full CI green on the code, f96855977, 341 jobs)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51456582213
Branch `packet/BATCH-262` from `packet/BATCH-261`. Integrator lane, finished by a second one: no new feature. Critical: six migrations, rights to read, locks, stored holds. No permission, grant, role, table beyond BOOKING-EDGES-1's `record_holds`, dependency or AI exception added at the join. Join review (`origin/claude/review-BATCH-262`): REVISE at `4b62de237`, answered below; ACCEPT at `813d56cfa`, its two small points cured in `43c614412`.

## Merges
1. BOOKING-EDGES-1 `adc670d0f`, `c817b71f5`, `e471bc070`. 2. GREEN-TAG-1 `1bfcaa456`, `7724d9f0e`, `d502ccb58`, `f5dab30ea`, `c7bbc8f44`, its end `3d7da4140`. 3. FACTS-1 `a300525d5`. 4. STEPS-1 `f3ceabec9`, last. BATCH-261 at `37cbea706`, `193a7c301`, `b3b27e443` and its final `e19532514`, which holds batch 260 and `origin/main` `7ed670de1`.

## Numbers
- **Migrations.** 0263 booking_booked_record, 0264 record_holds; 0265 record_open_clocks (one function for GREEN-TAG-1 and FACTS-1), 0266 opened_record_holds; 0267 progress_remaining_record; 0268 reviewed_booking_steps. No older copy is left. 0266 differs from its piece by the "already open" rule and `record_hold_puts`. Next free: 0269.
- **Readers.** BOOKING_PERIOD_SURFACE 185, MOVE_CONDITION_OPERATION 186, LINKED_STEP_KEEPS_OPERATION 187, OPENED_RECORD_OPERATION 188, OWN_WORK_CONDITION_OPERATION 189, RECORD_FACT_OPERATION 190, LINKED_STEP_LIST_OPERATION 191. Each above the highest of any family before it (184). Next: 192.
- **Snapshots** made again on 268 migrations; the two `attest_booking_approval` stand in the test image's order. Tables 330.
- **Shards.** 671 files in 301 shards, two GitHub jobs of 151 and 150 (limit 250). `pack-postgres-shards --check` moves none. No file was added after the first full run.

## The join review, answered (each red first)
1. **A step that leaves the unit where it is could never be confirmed** (`stillHeld`, `letGo`, `goesOn`). The family is read from the reviewed step (`reviewedFamily`); a test asks every value a review can promise, of every family.
2. **Two records that wait for each other for good** are found wherever the step on the unit stands in the list. The compiler asks it at every compile; nothing live before 262 can hold a list, so no recorded design is judged more strictly.
3. **"Already open" where the opener's own step puts the unit into repair**: the open job gets it as a new job would; has it the unit already, only the opener lets go; has a third record it, the opener keeps it and the page says so.
4. A cancelled record lets go of all it has, whatever its step is about. One order for the key of a due job: before any row, in a step that opens and in a list, as its button takes it.

## The first full run (51418089796 at `0d17e0e20`): 299 of 311 database shards green, 4 red, 8 cancelled when it was stopped
- **A fault in the program, cured.** A press on a malformed catalogue was refused before the operation boundary permission was asked, and the attempt was not recorded. The gateway reads the pinned operation once, for the opened record and for the list; what it cannot read goes to the ordinary door. `semantic-gateways` is unchanged and green (52). One of its 19 red tests had another cause: six comments used words that this file may not hold; they are reworded.
- **The rule about settled records stays.** `g16-linked-reads-s2` built a header with lines whose edits are approved after its first stage, by taking the edit's guard away. The compiler refuses that, and the unit test now asserts its sentence. **No owner gets there another way:** lines added after the approval close the later stages; the shipped headers with lines that have stages (sales order, purchase order, bookkeeping draft) are edited in Draft alone, and Customize adds no stage to a shipped type. "Every live line in the same commit" is proven by an edit in the first stage and by an approved move that carries a value. `approved-header-change-refused` stands for `approved-change-rederives-lines`, whose shape no longer compiles.
- The limit of 60 periods lives in the canonical model, with the text of batch 263; no baseline was raised. Two unit files ran in two parts each and now run once.
- Shards 215, 219 and 252 were batch 261's, cured there. **The robot guard, asked of 0263 to 0268:** the one new table, `record_holds`, names actions in `taken_by` and `let_go_by`, never a person, so no trigger is owed (`standing-authority` 15 of 15).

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
Sandbox PostgreSQL 16 en_US.UTF-8, Node 22.22.2, the machine's Chromium; on the cured code unless said.
- **PostgreSQL and browser: 68 files, 480 tests, all green at the end.** Every file of the four red shards and of the eight that were cancelled; those that press an action, a list or an opened record (`step-actions` 10, `step-list` 8, `step-edges` 13, `step-edges-locks` 5, `lists-meet-holds` 9, `open-already-takes-over` 5, `linked-step` 14 and its `-move`, `-return`, `approved-linked-step` 8, the 11 `returned-unit-*`, `booking-edges-check` 7, `booking-edges-exchange-return` 12); those that read the period limit (`ready-to-bill` 13, `merge-running-time` 13, `bill-at-cap*`, `charge-so-far*`); 261's cured files. `owner-clicks-rental` was red once because Chrome was killed for want of memory, and green alone. `migrations` and `trust-substrate`: 13 of 13 on a cluster that sorts by byte, as the test image does; on en_US five say that the two `attest_booking_approval` change places.
- They ran before 261's last merge and before the period limit moved to another line of the same file; neither changes what a program does.
- **On GitHub, first full run:** the unit parts, walkthroughs, every browser runner, compile budget, scans and 299 shards green. Agent tests and web contracts did not start there.
- **Here:** agent, contracts, compiler and integration 347 tests, 346 passed, 1 skipped, 0 failed. Unit, all three parts: 3,927 passed, 0 failed, `compile-perf-combined` 5 among them (`language-conformance-ledger` was killed for want of memory and ran again alone, 24). Architecture: all 42 files, 416 passed, 6 failed: the six that need a real `docker ps`, or a lease that root cannot be refused, as on batches 260 and 261.
- Clean: typecheck, the production build, eslint and prettier on touched files, `regen-shared --check`, `pack-postgres-shards --check`, `expected-red validate` (6,191 entries), app release, demo release, release lineage, boundaries, `git diff --check origin/main...HEAD`.

## Controls for GitHub
New: BATCH-262 (24), G16-LINKED-READS-S2 1, BOOKING-EDGES-1 (69), FACTS-1 (30), GREEN-TAG-1 (29), STEPS-1 (27). Re-pointed: G16-LINKED-READS-S2 2, BILL-TAKEN-1 1, BOOKING-1 1, BUILTIN-LINKS-2 1, CANCEL-EFFECTS-1 2, G19-CLASS-RESERVATION 1, HOLD-EDIT-1 1, LINKED-MOVE-REDO-1 2, LINKED-STEP-MOVE-2 2, MERGE-RECORDS-1 5, ONE-DOOR-1 1, OWNER-DEPOSIT-1 1, P2P-2 1, PART-FOR-JOB-1 1, X14-CUSTOMER-LINKS-S3 7; and `hold-identity-locks` (CUSTOM-RESERVATION-SOURCE-1), whose line moved.
- **Run 51417965134 at `0d17e0e20`, 206 controls: 201 red for the declared reason, 4 not, 1 still running (`x14-decide-stale-price`, red as declared here).** The four were stopped by the right test with other words than declared, and declare the true ones now: `batch-262-due-key-after-rows`, `batch-262-stays-of-no-family`, `batch-262-approver-reads-signed-unit`; `batch-262-approved-step-leaves-it` stops at an assertion that has words of its own now.
- **Red and restored here, on the cured code:** those four, `batch-262-approval-covers-any-unit`, `batch-262-malformed-catalogue-unrecorded` (new), `approved-header-change-refused` (new), `header-write-rederives-lines`, `header-derived-before-lines`, `move-with-patch-rederives-lines`, and seven of STEPS-1 (`step-edges-` one-clock, stage-after-own-move, company-before-number, words-of-the-whole, own-change-is-no-change, changed-by-another, this-press-only), `x14-decide-choice-binding`, `x14-decide-stale-price`.

## Listed
- TAKE-OVER-2: a finished opener keeps its hold when a third record has the unit, until it is archived; said before the press.
- LIST-AND-RECORD-1 (above). Two approved jobs on one unit whose approved ends would both leave it: take the approval off one. A linked move with its own approval after a step that raised that record's revision offers a yes and then says that it needs approval (STEPS-1). A request repeated after the taken-over job was closed could make a new one: the first left no receipt.

## Not verified
- The second full run on GitHub, and there the controls changed or added since `0d17e0e20` (the four, the two new ones, and two of G16-LINKED-READS-S2).
- The other PostgreSQL files of the four pieces were not run again here; they were green on GitHub at `0d17e0e20`.
- What each piece's own record lists.

## For the owner, two sentences each
- **Who has a unit.** A unit that two jobs work on is free only when both have let it go, and the page says who still has it. An action can wait for a booking or warn of one.
- **Back, checked, repaired, free.** A returned unit opens its check by itself, a failed check opens the repair, and nobody can book it in between. If a job is open already, that one gets the unit and no second is made.
- **Rules that ask.** An action can wait for the job's own parts, clocks, amounts and visits, or only warn. Two rules that would block each other for good are refused when you save them.
- **One press, several steps.** One action can now do up to four steps, for example send the visit out, start the job and draft the bill. All of it happens or nothing, except a step you allow to stay undone.

## Test it yourself
1. Take one unit into repair on two jobs, finish the first: the page says that the second still has it; finish that one and it is free.
2. Return a rented unit, answer the check with a failure: a repair opens and the unit cannot be booked until it is done.
3. Customize, "A move also does a step": add two steps to one action, publish, press it and read the numbered list before you confirm.
