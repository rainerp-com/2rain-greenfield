# SELL-HOME-1 — only a thing that is free and at home is sold or written off

Status: BUILDING
CI tier: pending full
Branch `packet/SELL-HOME-1` from `packet/BATCH-274` 610cd3762. Critical: bookings, stock. Trades: hire of units (sold, written off), a workshop's loan units or a room or vehicle taken out of use. No trade word in the code.

## Design
**Exists, reused.** The rule on an action (`guardMove`, `move-condition.ts`): one state writer asks it under the record's row lock, for every route. Its `notBooked` finds held, confirmed and handed-over bookings of the record. `hasNow` (HAS-NOW-1) says who has a record now: a booking, a check or repair that took it by a step, an exchange, a record that was opened about it. The review's own reads: `previewMoveStop` (a refusal said before the yes) and `previewMoveWarnings` (page, assistant, approver, Today). The slips: a stock adjustment (Stock differences, COUNT-BOOKS-1) and the slip of a sale.

**Missing.** One question: `notBooked` does not ask `hasNow`. So a unit in a check or a repair can be sold, and nothing says that its stock stays.

**New: two optional words on `notBooked`, no new kind of change.**
- `nobodyHas: true`: also refused while anything has it. Every booking and every holder is named with its day, each only to a person who may read that record; else "a record that is not shown to you".
- `stockLeaves: 'sale' | 'adjustment'` (only beside the first, only where the type is stock): the company says by which slip its stock leaves. Never read from a stage's name or mark (rule J). Not said: the note names both slips.
- Without them a release keeps its bytes. With them: reader rung 240 (provisional). No migration, permission, role, account.

**At home** needs no third question. The database moves a unit's stock only together with its hand-over and return (0221), and no release may cut that link while one is out: "out" and "somebody has it" are one fact. What a stage such as "On its way" means is said by the company: it offers the action from there or not.

**Stock: said, not posted.** The review of the action says that the unit's stock stays, what and where, and which slip is still to be made; the review of an action that leads back out of that stage says which slip to reverse. Why not in the same press: an adjustment has its own right, its own reviewed figures and yes (COUNT-BOOKS-1) and is closed until opened by name; a sale's cost belongs to the sale's line, which nothing links to the unit; and a slip made before the action would be taken twice. The order is free: slip first or action first.

**Doors that change:** the page, list and board (`heldWarning`), the Task page, the assistant's plan and the approval list say it before the yes; the press refuses in the one writer, so also a linked step of another record, a follower or the daily run, an import and the API.

**Functions that change:** `MoveConditionDefinition`, `CompiledMoveCondition`, `RECORD_FACTS.notBooked`, `bookedFact`, `previewMoveStop`, `previewMoveWarnings`; Customize: `guardMove` (form, apply, assistant, approver's words). The approver also reads when the stage it leads to does not stop bookings.

**Limits.** A booking by kind (any unit of a class) is not a booking of this unit. A confirmed booking whose hours are over and that was never handed over stands no more, as today. A lost unit whose hire is still open is not written off: Return it first.

## Questions
None that stops the work. For the design read: is "said, not posted" enough for the owner's "or says plainly which slip is still to be made"?
