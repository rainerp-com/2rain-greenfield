# STAGE-BILLS-1 — When this stage is reached, prepare the bill

Status: BUILDING
CI tier: pending full
Branch `packet/STAGE-BILLS-1` from `packet/BATCH-276` 0b441ccf4. Critical: money. No new role, permission, ledger role, account or tax rule. No question for the owner. Migration 0348 and page reader 248 / operation reader 256 are provisional (BILL-PRICE-1 holds the same numbers).

## Exists, and is reused
- **Steps of an action** (STEPS-1, STEPS-2, LOST-UNIT-2): “Bill lines” and “Generate charges” as steps, rehearsed in a transaction that is rolled back, so the review shows the very draft; one yes, one commit; a digest binds what was read; `whenNothing: goOn` passes over an empty step.
- **Buttons**: lines, taken parts, clocked time, charges. One draft per record (`lockRecordDraft`), once-only rows per line, entry, slip line and period.
- **Agreed price in shares** (BILLED-STANDS-1: `pressStop`), **shares with a deposit** (EVERY-LINKED-1), one draft for sections (SECTIONS-ONE-BILL-1).
- **Undo of an action** (`undoes`, `takeBackPlan`), “Ready to bill”.

## New
1. **The block** in Customize, “When this stage is reached, prepare the bill”: a record type and one of its actions. It writes one ordinary step for each bill button the type has, charges first, each `goOn` when it finds nothing. No new kind of step is stored. New: the buttons for taken parts and clocked time may be such a step (only with `goOn`, so the closed list of the sign-in already holds them).
2. **What a line is** (`marks` on a button that bills lines or taken parts): the owner names a choice of the line and which options mean *agreed total*, *extra on top*, *never billed*, *waits*. A line without a mark is ordinary. Nothing is guessed: no `marks`, the same bytes and the same bill.
   While a live line with an amount is marked *agreed total*, every button of the record bills that line and the extras, nothing else: other lines, hours, parts and charges are covered and named. If something it covers is on an issued bill already, the total is refused with that bill's number and the way out. A draft of covered work goes off by its own button, before the total goes on, in one list; Issue refuses a draft that still holds covered work.
3. **A difference charged on** (`difference`: expected cost, actual cost, percent). Owed is the price of the actual less the price of the expected, each rounded once; less what earlier difference lines billed. A line of its own, once: “Outside work on Job 7: cost 135.00 instead of 120.00, plus 20 %”. The first line is never changed. Less than expected: said, with the credit to give by hand, never billed. An empty actual cost makes none.
4. **What must wait** (`waits`): until every unit the record booked is back, or until the linked record is in named stages. Not met: not billed, named as waiting with the reason and the amount. Met: the next press bills it, onto the draft of the same press.
5. **A deposit that follows** (`depositOf`: an amount of the record, or of the one it belongs to): each line's part is its share of what is agreed, to the cent; the last line by number takes the rest; a part already on a bill stays as billed and the others share what is left. It still comes off the bill as today, by applying the customer's money.
6. **Undo**: the action that leads back may take off the draft lines this press made, and the draft when nothing else stands on it, through their ordinary Remove. Issued since: refused, with the number.

## Doors and functions that change
`docgen-bill.ts` (marks, difference, waits, deposit), `docgen-time.ts`, `billing-generate.ts` and `billed-stands.ts` (`pressStop`: covered by a marked total), Issue in `open-item-capability-executor.ts`, `linkableAction`, `step-locks.ts` (keys and rows of taken parts and time), `press-steps.ts` (`takeBackPlan`), `unbilled-lines-read.ts` (“Ready to bill” counts the same), `document-generation*.ts`, the form, the approver's text, the assistant. 0348: `staff_member_closed_part` and `staff_part_waits` from 0347 whole, plus the new part.
**Locks** (ADR-0094 point 9): one new key, the record's own bill (`northstar.docgen.covers`), only where a type has an agreed mark; before the button's key, so before any row; a list takes it with the engines' keys, sorted.

## Meets
RENT-STOPS-1: when the rent ends is its part; here charges are what Generate says, and “back” is the booking's own state. BILL-PRICE-1, PRICE-LIST-ANY-1: both renumber 0348; `docgen-bill.ts` is not theirs.

## Left as it is
“Collect” on an invoice type bills records of their own; no agreed total of another record covers them.
