# STAGE-BILLS-1 — When this stage is reached, prepare the bill

Status: BUILDING
CI tier: pending full
Branch `packet/STAGE-BILLS-1` from `packet/BATCH-276` 0b441ccf4. Critical: money. No new role, permission, ledger role, account or tax rule. No question is open. Design read (`origin/claude/review-STAGE-BILLS-1`): REVISE at b9d0f089a, eight rulings, answered below.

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

## Doors and numbers
`docgen-bill.ts`, `docgen-time.ts`, `billing-generate.ts` (`CHARGE_STOPS`), `billed-stands.ts`, Issue (`open-item-capability-executor.ts`), `docgen-open-drafts.ts` (one bill with rent drafted before), `press-steps.ts`, `step-locks.ts`, `record-follows-host.ts`, `unbilled-lines-read.ts`, `credit-exposure.ts`, `parts-out.ts`, `module-runtime-interpreter.ts` (the second total). New: `bill-rules.ts`, `bill-rules-read.ts`, `bill-rules-draft.ts`.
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

## Controls (`test/evidence/STAGE-BILLS-1.expected-red.json`, 19)
`sb-`: CONTROLS
22 older ones that change the two staff functions point at 0348, `bst-agreed-price-only-typed` at the new line. Deleted: `batch-262-bill-taken-as-step` (it guarded that taken parts are no step; now they are); its test stays, with the new answer.

## Gates
GATES

## Decisions
- “Undo” is best an action of its own: a job that is billed can then still be reopened by the ordinary one.
- After an undo the other lines of a shared draft are issued only when their button is pressed again.
- A record without a customer: the action goes on and says that nobody is named to bill.

## Filed
- An agreed total covers its own record only, not a linked one, and not what “Collect” takes; Customize and the approver's text say so.
- An option added later to the marked choice counts as an ordinary line until the owner says otherwise.
