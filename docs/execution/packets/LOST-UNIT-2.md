# LOST-UNIT-2 — "Report lost" on today's code, and what the trial found

Status: BUILDING
CI tier: pending full
Branch `packet/LOST-UNIT-2` from `packet/BATCH-274` 610cd3762, with `packet/LOST-UNIT-1B` 4ff70084d merged. Critical: money, stock, bookings. No new role, permission, ledger role, account or tax rule. No question is open.

## The join (done, before any repair)
Migration 0294 is **0327**: its seven booking functions stood unchanged since 0293, 0254 and 0292; `staff_member_closed_part` is 0325's text plus the eight rows of 1B. Readers 219 and 220 are **240 and 241**. Generate charges keeps SEVERAL-UNITS-1's members; the step of an action is one more way to press it, and what it tells of a line has that line's name. Seven controls point at 0327.
Green on the joined tree: `lost-unit` 11, `-bare` 10, `-dates` 6, `-ahead` 2, `-clicks` 1, and the unit files it touches.

## What is there and is reused
The hand-over's stock grant holds the number that left (BOOKED-NUMBER-1); `lineStock` takes named numbers and Put back returns the slip's own; the tax of a line is the type's setting (T3A, T4A) and stops at Issue by name; "Changes" (HISTORY-1) lists a record's documents; `plainRefusalSentence` is the one place that words a refusal; a press's receipt answers the same key again.

## What changes, by repair
1. **Number.** `booking_stock_stands` also says the number. The line a list adds hands exactly that one to the take step (`letActionTakeNumber`), the review shows it, Put back returns it. Not known: refused by the unit's name, with what to do.
2. **Tax.** No code of ours: the lines take the code of their button or rule; one without is refused by its name and the setting to fill in.
3. **Refusals.** One function (`refusalInList`) gives the refusal's own sentence for each step of every list, else names the button that is there. A missing right names the right by its label and the roles that hold it, never the figure.
4. **Two at once.** A failure while a review is shown again is told as what it is: who did it already, that it changed, or the first press's own answer. "Access denied" only for `SemanticOperationPolicyDeniedError`.
5. **0.00.** A line somebody chose to bill at 0.00 stands on the invoice; generated charges of 0.00 stay out. It has no amount in the entry.
6. **Billed too much:** each invoice with its days and amount, in the review and in the refusal of the undo.
7. **History.** The row of an action that did steps says the day, the reason and the numbers of what was made, each number only to who may read that record.
8. **R3-1:** `booking_others_until` counts a 'completed' booking like a past 'confirmed' one.

## Step 3: one unit of several (new)
The line books, its order bills. A step of a line may act on the record the line belongs to: Generate charges, a line in a table of it, the take and the bill of that table. Locks: the line first, then its header (ADR-0094 point 9). A job that follows the booking is named in the yes and called off, moved or left as its own rule says.

## Doors and functions that change
Migration 0327 (`booking_stock_stands`, `booking_others_until`, `booking_loss_facts`), `press-steps.ts`, `line-stock-draft.ts`, `docgen-bill.ts`, `billing-generate.ts`, `billing-corrected.ts`, `record-changes-read.ts`, `linked-step.ts` (model, Customize, apply, runner), `step-actions.ts`, `plain-refusals.ts`, `surface-runtime.ts`, `semantic-operation-gateway.ts`.
