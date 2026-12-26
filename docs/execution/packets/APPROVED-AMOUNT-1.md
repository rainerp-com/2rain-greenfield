# APPROVED-AMOUNT-1 — an approved amount changes only after the approval is taken back

Status: BUILDING
CI tier: pending full
Branch `packet/APPROVED-AMOUNT-1` from `packet/BATCH-277` 13bc904ac. Critical: money, permissions, one migration. Names and amounts are invented. No new role, right, ledger role, account or tax rule. No question is open; the choices the owner may change stand under "Choices".

## Before
- An estimate without lines, approved at 980.00 by somebody whose limit is 999.99, stayed open for editing: 1,020.00 was saved and it stayed Approved. The approval was used up by the move and nothing looked at it again.
- The same hole, further on: a record that went through at 500.00, where nobody had to approve, could be changed to 1,020.00; a button that asks for a value could write the amount; an amendment of a line took a released order from 900.00 to 1,800.00.
- **Another record changes** (a rate, a linked price): nothing moved by itself. A stored formula keeps what its last save read. But the next save of ANY field of the approved record read the rate again, so a note turned 980.00 into 1,020.00 without a word.

## Now
1. **When an approval stands.** A record went through a move that is approved by amount and has not been back since in the stage that move starts from. Only the design's own move decides it; no stage is guessed from its name or place. A move back, by whichever action, ends it; the next press asks again.
2. **The rule**, asked by the writers themselves before and after each write, in its transaction: while such an approval stands, a write that changes the amount (or its currency) is refused and rolled back whole, up or down. "Approved at 980.00 by Priya Holt. Take the approval back to change the amount. “Reopen” does that." Where the design has no action that leads back, it says so.
3. Went through where nobody had to approve: a new amount that needs nobody either is saved; one that needs somebody is refused, in its own words.
4. Whoever may not read the amount is refused without the figure.
5. **Another record changed:** a save of another field keeps the amount as approved: what it was worked out from is not read again while the approval stands. Changing the record's own link that it is worked out through is refused.
6. **Changed before this version:** such a record keeps its approval; its page says "Approved at 980.00, now 1,020.00", and the buttons that make a record or an order from it, bill its lines or collect it ask for a new approval first. Writing back what was approved is open.

## Doors and functions
- `approved-amount.ts` (new): the question. `module-runtime-interpreter.ts`: `updateRecord`, `insertRecord`, `setRecordLink`, `setArchiveState`, `transitionRecordState` ask it themselves, so the page, the assistant, linked steps, automations, a calculation, a totals refresh and an undo cannot go round it; an import only makes new records. `deriveStoredDecimals` and `keepIssuedCalculatedValues` for point 5. `purchasing-order-lifecycle.ts`: an amended quantity.
- `docgen-capability-executor.ts`, `docgen-bill.ts`, `docgen-collect.ts`: point 6. `serving-gateways.ts`: the figure, by the person's own read of the record. `move-approval-service.ts`, `record-approvals.ts`, `surface-composition.ts`: what the page says.
- Migration 0353 (provisional): `move_approval_standing` (reads only, in the trusted tenant and the named company), an order number and an index on `record_creation_occurrences`. No table, no grant to a person, nothing new in the sign-in: `approvalAmount` stays closed there as it was.
- Lock order as ADR-0094 point 9: the line, then its record FOR SHARE, both held already by the writer.

## Choices (the owner may change them)
- Closing an order's line at what was received stays free: nothing more is bought than was approved. Any other change of a released order's total is refused; an order has no way back to its draft, so the way out is another order, or cancelling this one.
- Point 5 keeps the approved amount instead of showing a new one: the rate is read again once the approval is taken back.
- A record of before that nobody approved is not stopped from being billed.

## Meets
- **LINK-SET-LATER-S3:** a changed link goes through `setRecordLink` (which gets the view as its second argument here) and `refillRecord`, whose `updateRecord` asks. The join keeps both signatures.
- **STAGE-BILLS-1:** a bill prepared by a stage uses `docgen-bill.ts`; the one call beside its source lock stays.

## Controls (`test/evidence/APPROVED-AMOUNT-1.expected-red.json`, 11)
CONTROLS
Pointed at the new text, same claims: `bom1-all-or-nothing`, `header-write-whole-or-nothing`, `link-start-address-of-before`, `freeze-refusal-reaches-page`, `one-linked-snapshot-per-save`.

## Gates
GATES

## Filed
- New lines, archived lines and lines that move to another record are refused by the first-stage rule already; the question in those three writers is a second lock, tested directly and not through a page.
- A proposed change of an order's line is refused when it is applied, not yet when it is asked for.
- Collect with a price read through a link, and Bill time and Generate, bill by their own rates and not by the approved amount.
- A record type shared by all companies names no moves: there the stage it stands in decides.
- No live automation was run: an automation's write is the interpreter's, as every other.

## Test it yourself
1. As the owner, on a record type without lines, let “Approve” go by its amount: above 500.00 a role, above 999.99 the owner; add an action back to the first stage.
2. Approve one at 980.00, then edit it: 1,020.00 and 900.00 are refused in words, a note is saved.
3. Press the action back, write 1,020.00, press Approve: the owner is asked.
4. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/approved-amount.test.ts` (about 2 minutes).
