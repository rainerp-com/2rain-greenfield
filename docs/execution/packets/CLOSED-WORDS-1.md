# CLOSED-WORDS-1 — every refusal a person can meet says what stopped it and what to do

Status: BUILDING
CI tier: pending full
Branch `packet/CLOSED-WORDS-1` from `packet/BATCH-277` 13bc904ac. Words only: no rule, right, figure or migration changes. Findings F6 and F7 of TASKS-BOOKS, "Words only" and the archive line of TASKS-RENTAL and TASKS-BOOKS. No question to the owner.

## What exists and is reused
- `plain-refusals.ts` says the refusals that carry a sentence; `ledger-refusals.ts`, `refusal-sentences.ts`, `tax` and `void` tables hold sentences by code. All of them speak first, as today.
- `operationMessageRef` picks the ordinary diagnostic for everything else: "Save unavailable" or "Operation refused".
- `db/schema.snapshot.json` holds the last text of every database function, so the codes the database can raise are read from it.

## What is new
1. **One list, `refusal-words.ts`:** a sentence for each code that has none, said only where the page would have drawn the ordinary diagnostic. A code no person can cause is on the same list under a kind (changed meanwhile, a right, an inner check) and gets that kind's sentence. No value of a refusal is shown, but a closing day.
2. **An architecture test** reads the codes from the database picture and from the services' source. A code without a sentence turns it red and is named.
3. (a) a closed month names its day and the way out; (b) closing a month too early says when it can be closed, and a first step the books refused never says that earlier steps may have committed; (c) a menu leaves out a list the person may not open, and its typed address says so by the list's name alone; (d) "Ready to check" reads when the plan bills; (e) taking a hand-over back names the linked job that stays done; (f) an archive names the kinds and the first three records in the way that the person may see.

## Doors and functions that change
- `plain-refusals.ts` (the list behind it), the places of `surface-runtime.ts`, `surface-composition.ts`, `step-actions.ts` and `monthly-books.ts` that drew the ordinary diagnostic; the menu and the "Company access required" page in `surface-runtime.ts`; the words of prepared bills; the review of a taken-back hand-over; `dependentsSentence`.
- An unknown code keeps today's cautious text.

## Where it meets the neighbours
- ROLE-LINE-1 says the sentence of a rule on a line (`MODULE_VALIDATION_OPERAND_UNREADABLE`): this list has only the general words for it, behind theirs.
- Any piece that adds a refusal code adds its sentence here at the join; the test names the code.
