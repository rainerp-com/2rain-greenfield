# STAGE-BILLS-1 — When this stage is reached, prepare the bill

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/STAGE-BILLS-1` from `packet/BATCH-276` 0b441ccf4. Critical: money. No new role, permission, ledger role, account or tax rule. No question is open. Design read (`origin/claude/review-STAGE-BILLS-1`): REVISE at b9d0f089a, eight rulings, answered below. Code read (6f3ab1aa9): REVISE at bf8a085d1, six points, all cured. Cures read (ff2cfffd8): **ACCEPT at cd35628c0**, with two small cures, J1 and J2, made after it and not read again.

## What an owner gets
**1. The block** “When this stage is reached, prepare the bill” (Customize): a record type, one of its actions, and optionally the action that leads back. Whoever confirms the action reads on the same page what will be billed; the draft is made in that one yes; nothing is issued or sent. It writes one ordinary step for each bill button the type has, charges first. No second way to bill: the buttons for taken parts and clocked time may now be such a step too.
**2. What the lines of a bill are:** the owner names a choice of the line and what each option means: *agreed total*, *extra on top*, *never billed*, *waits until …*. Beside it a difference charged on, a deposit that follows, and the percent a stage bills up to. Without it: the same bytes and the same bill as before.

## The eight rulings
1. **Total.** 150.00 stands for 214.00 of lines, hours, parts and charges. Once billed its mark is held like its amount. 0.00 covers and bills nothing; an empty total bills nothing and says so. A second one is refused when it is saved, both named. What is agreed later is an extra on top.
2. **One answer** (`standingOf` in `bill-rules-read.ts`): bill buttons, the stage, Generate, the daily run, Issue, “everything taken is billed”, the credit limit, “Ready to bill”.
3. **“Nothing to bill”** is an answer, with or without notes, and never stops the stage. A button in shares takes the percent of the stage; without one it is left out and the review says so.
4. **Waiting** ends when something was booked and nothing is held, planned or out any more, however it ended. Nothing ever booked: billed with the rest, and said. It stands in “Ready to bill” in every live stage, and the closing action names it. A linked record is named by its type and stages, never by its name.
5. **Difference** only where the amount is the price of the expected cost, which is held once issued; otherwise “look at it by hand”. Lower: the credit to give is named, no bill changes.
6. **Words on paper** are the owner's own or “difference”; never a cost or a percent.
7. **One order of keys** (ADR-0094 point 9, new paragraph; `billKeyOrder`): total, lines or time, draft, shared draft, the others, the charges, the rows. For lists, buttons, Generate and the undo.
8. **Deposit:** only sections that were taken up count; a billed one keeps its part; the last takes the cents; never over the deposit; what is left over is named.

**Undo** takes off what the press drafted, and the draft when nothing else stands on it. A line of somebody else stays; what another press put there since is said; issued: refused by its number; issued and void since: goes back. **By a person on the page only:** an automation, a file or the assistant that presses this action is refused, and the change says so before it is saved.

## The six points of the code read
1. **Several units.** Issue asks for a total over every record a line names, so 540.00 of rent for two pumps is not issued beside 200.00 agreed. The way out: remove that draft; the total is then billed by itself.
2. **Credit limit** by the marks as they will stand: 300.00, work 314.00, agreed 150.00. Removing the total, making it an extra, or making covered work an extra is asked again; writing the total on an open job is not refused.
3. **Deposit** only on a button that names its stages; otherwise Customize says so.
4. **0.00 agreed** covers by itself, so such a job can be filed; an empty total does not.
5. **Undo:** the bill's number only to who may read bills; a bill that is void or credited in full stops nothing, also when its work is not billed again.
6. **Taken parts that wait** stand in “Ready to bill” and in the words of a closing action.

**J1.** An undo asks what stands of the lines the press billed, whatever record they bill: a visit that billed 45.00 on its job is not undone while that bill is issued; void, it goes back. **J2.** A taken part of our own (10.00) no longer hides one that waits (54.00). Each red first.

## Doors and numbers
`docgen-bill.ts`, `docgen-time.ts`, `billing-generate.ts` (`CHARGE_STOPS`), `billed-stands.ts`, Issue (`open-item-capability-executor.ts`), `docgen-open-drafts.ts` (one bill with rent drafted before), `press-steps.ts`, `step-locks.ts`, `record-follows-host.ts`, `unbilled-lines-read.ts`, `credit-exposure.ts`, `parts-out.ts`, `credit-limit-kept.ts`, `module-runtime-interpreter.ts` (the second total). New: `bill-rules.ts`, `bill-rules-read.ts`, `bill-rules-draft.ts`.
Migration **0348**: `bookings_of_records` (one word, no booking told), `open_item_supplied_by_receipt`, and `staff_member_closed_part` and `staff_part_waits` from 0347 whole plus `kind=rules`, closed in the real sign-in. Readers: operation 256, surface 257. All provisional.

## Meets
- **BILL-PRICE-1** uses 0348 and 256 too: whoever joins second takes the next numbers and states the two staff functions from the other's text. **PRICE-LIST-ANY-1:** the same if it closes a part.
- **RENT-STOPS-1:** when the rent ends is its part. Here charges are what Generate says, and “back” is the booking's own state.

## Test it yourself
1. In Customize, “What the lines of a bill are”: on the costs of a repair job let “Agreed total” be the agreed total and “Extra” an extra. Then “When this stage is reached, prepare the bill” for Complete, back by an action of its own.
2. A job with parts and hours for 182.00 and a cost “All of the job”, 150.00, agreed total. Press Complete: the review shows one line of 150.00 and names what it covers. Confirm: one draft of 150.00. Press the action back: the draft is gone.
3. Expected 120.00, sold at 144.00, 20 %: complete, reopen, write 135.00 as what it cost, complete: 18.00 more, a line of its own.
4. A hire with “Freight back” 60.00 that waits until all is back: “Bill extras” names it as waiting; return the unit and close: rent and 60.00 on one bill.
5. A project with a deposit of 1,000.00 and sections of 4,000.00 and 6,000.00: finish both: 400.00 and 600.00 come off.

## Controls (`test/evidence/STAGE-BILLS-1.expected-red.json`, 22)
`sb-`: total-stands-for-its-work, total-stands-for-the-rent, covered-draft-not-issued, billed-before-the-total, one-total, mark-held, never-billed, difference-once, own-price-no-difference, waits, several-units, deposit-only-taken-up, deposit-never-over, one-order-of-keys, undo-of-an-issued-bill, undo-keeps-the-others, limit-counts-the-total, closed-in-sign-in, closed-in-sql, several-units-one-total, limit-asks-a-changed-mark, undo-names-no-number. Each was red for its reason and restored in the lane.
22 older ones that change the two staff functions point at 0348, `bst-agreed-price-only-typed` at the new line. Deleted: `batch-262-bill-taken-as-step` (it guarded that taken parts are no step; now they are); its test stays, with the new answer.

## Gates
Run in the lane. The full quick suites ran at 7ceabdc733; after the cures of the code read: types, lint, 47 unit and architecture files that read the changed code, and the PostgreSQL files named with *.
- Types of the whole tree, ESLint and Prettier on the touched files: clean. `regen-shared --check`, `expected-red validate` (7983 entries), boundaries, app release, demo release and release lineage: green. Schema picture: 348 migrations, no drift.
- Unit 524 files, compiler 21, integration 30, agent 8, `surface-runtime-contract`: green in the end. Architecture 47 files: green but for **six tests this sandbox cannot run**: three of `dependency-boundaries`, one of `repository-hygiene` (real Docker), two of `test-lock-observability` (a user that is not root).
- PostgreSQL, own files: `stage-bills-shop` 12*, `-hire` 7*, `-sections` 6*, `-people` 8 (ten rounds each), `-limits` 17*, `-rent` 5, `-units` 4*. Neighbours, 54 files (bills, shares, time, steps, undo, lost units, several units, credit limit, money asks, followers, open items, staff, migrations): green in the end; again after the cures: `credit-limit`, `-agreed`, `-again`, `-together`, `parts-settled`, `billed-stands`, `-free`, `ready-lines`, `ready-to-bill`, `start-undo`, `lost-unit`, and `taken-stages`*. After J1 and J2: own files `-limits` and `-shop`, `billed-stands`, `-free`, `parts-settled`, `ready-lines`, `ready-to-bill`, `start-undo`, eight quick files, and the two undo controls red and restored. `lost-of-several` failed twice on an overloaded machine (a wait for stock keys ran out); beside the old code on a calm one both are green with the same times.
- Older controls whose text changed: `bst-agreed-price-only-typed`, `credit-limit-line-back-not-asked` and `rc-closed-in-sql` red and restored. The other 21 that point at 0348: their text is checked, not run.
- **Not run:** the browser specs, the production build, the other PostgreSQL files and older controls. They ride the batch. Not tested by a file of its own: an import (it presses no action, so it drafts nothing).

## Decisions
- “Undo” is best an action of its own: a job that is billed can then still be reopened by the ordinary one.
- After an undo the other lines of a shared draft are issued only when their button is pressed again.
- A record without a customer: the action goes on and says that nobody is named to bill.

## Filed
- After the undo of a press whose bill was credited in full and not freed, nobody says that this work is billed no more.
- From the code read, no round: a bill step of an older design joins an open rent draft (same cents, one draft instead of two); a total in another table than the one the credit limit adds up is not seen by the limit; a share drafted by hand up to 90 % is lowered to the stage's percent, and the review shows it; an option marked later does not stop a draft that stands already.
- For the join: LINES-MOVE-1 and LINES-FOLLOW-1 must ask `standingOf` before a covered line or a total moves; 277 and 278 state the staff functions from the last text and take new numbers.
- An agreed total covers its own record only, not a linked one, and not what “Collect” takes; Customize and the approver's text say so.
- An option added later to the marked choice counts as an ordinary line until the owner says otherwise.
