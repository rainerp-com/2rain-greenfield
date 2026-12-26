# APPROVED-AMOUNT-1 — an approved amount changes only after the approval is taken back

Status: BUILDING
CI tier: pending full
Branch `packet/APPROVED-AMOUNT-1` from `packet/BATCH-277` 13bc904ac. Critical: money, permissions, one migration. Names and amounts are invented. No new role, right, ledger role, account or tax rule. No question is open; three choices the owner may change stand under "Choices".

## Today
- An estimate without lines, approved at 980.00 by somebody whose limit is 999.99, is still open for editing: 1,020.00 is saved and it stays Approved. The approval is used up by the move and nothing looks at it again.
- The same hole, further on: a record that went through at 500.00, where nobody had to approve, may be changed to 1,020.00; a button that asks for a value may write the amount in the very move that was approved; the action of a line may change a total its record was approved by; a change of a released order's line needs a yes, but of anybody who may approve changes, whatever the amount.
- **Another record changes** (a rate, a linked price): nothing moves by itself. A stored formula keeps what its last save read. But the next save of ANY field of the approved record reads the rate again, so a new note turns 980.00 into 1,020.00 without a word.

## Reused
The amount and its reading under the record's lock (`readApprovalAmount`), the used-up requests with amount and decider (0119, 0300), the moves every state writer names (`record_creation_occurrences`, 0075), the refusal's way to the page.

## New
1. **When an approval stands.** A record went through a move that is approved by amount and has not been back since in the stage that move starts from. Only the design's own move decides it; no stage is guessed from its name or place. A move back, by whichever action, ends it; the next press asks again.
2. **The rule**, asked by the writers themselves before and after each write, in its transaction: while such an approval stands, a write that changes the amount (or its currency) is refused and rolled back whole, up or down. "Approved at 980.00 by Priya Holt. Take the approval back to change the amount." Then the design's action that leads back is named, or that there is none.
3. Went through where nobody had to approve: a new amount that needs nobody either is saved; one that needs somebody is refused, in its own words.
4. Whoever may not read the amount is refused without the figure.
5. **Another record changed:** a save of another field keeps the amount as approved: what the amount was worked out from is not read again while the approval stands. Changing the record's own link does read it, and is refused if the amount moves.
6. **Changed before this version:** such a record keeps its approval; its page says "approved at 980.00, now 1,020.00", and a button that makes a bill or an order from it asks for a new approval first.

## Doors and functions
- `approved-amount.ts` (new): the question. `module-runtime-interpreter.ts`: `updateRecord`, `insertRecord`, `setRecordLink`, `setArchiveState`, `transitionRecordState` ask it themselves, so the page, an import, linked steps, automations, the assistant, a calculation, a totals refresh and an undo cannot go round it; `deriveStoredDecimals` for point 5. `purchasing-order-lifecycle.ts`: the change of an ordered quantity.
- Migration 0353: `move_approval_standing` (reads only, in the trusted tenant and the named company), an order number and an index on the occurrences. No grant to a person.
- The words: `plain-refusals.ts`; the record's approvals; the buttons that make a document.
- Lock order as ADR-0094 point 9: the line, then its record, both held already by the writer.

## Choices
- An amount that goes down is refused too (charter).
- Closing an order's line at what was received stays free: nothing more is bought than was approved, and an order has no way back to its draft.
- Any other change of an approved order's total is refused; the way out is another order, or cancelling this one.

## Meets
LINK-SET-LATER-S3: a changed link goes through `setRecordLink` and `refillRecord`, which ask here. STAGE-BILLS-1: a bill prepared by a stage uses the buttons' own path (point 6).
