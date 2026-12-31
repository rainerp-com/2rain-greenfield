Verdict: REVISE
1a57e49c5269d912468dac1f7d8713a71ccd9474

Read by READ-BLOCKS-PROOF-1-2, 31 December 2026, by git only: the difference befd315103..1a57e49c52 (seven files, tests and record). Nothing was run; what follows is read in the code of this commit.
In short: the first must is cured. The second is cured in its facts (the sold thing stays in stock, said and asserted), but the cure adds a sentence that is not so: that no block can take it out. The program does that today. One must, in the record, two test files and the open note.

## Must

**M-1. "No block does it" and item 9 are not true: a step of an action takes stock out today, and taking the action back puts it back.**
The record now says "What is sold or given up stays in the stock until a person posts an adjustment; no block does it", item 9 says "No step of a sale or a repair takes a thing out of stock, or puts it back", and asks for a new step, "reversed when the action is taken back". That step is there:
- `declareLineStock` on lines that name an item, a quantity and a place gives the record the step "Take ... from stock" (`makeSlip`) and, of the slip it makes, "Take from stock" (`takeStock`: "It takes the parts of that slip from stock, as Confirm on the slip does", `step-list-words.ts`). Row (a) of this very piece declares such lines.
- `test/postgres/step-posting.test.ts`, P1: one yes makes the slip, takes it, issues the invoice; on hand 10 to 7.
- `test/helpers/lost-unit-design.ts` (LOST-UNIT-1B) is almost row (e): one press writes a booked unit off, adds the line, takes the unit out of stock at cost and bills it. "Undo report lost" has the step "Take back Report lost". `lost-unit-cases.ts` asserts the stock after the press (one less) and after the undo (as before).
Why it matters: the list of what to build next is taken from this record, and the open note `what-blocks-cannot-do-yet` already offers this step as a piece to claim. Somebody would build a second way to take stock out. The owner also reads that it is missing.
The new unit test does not notice. `stepsOnBuiltIn` asks a company whose sales and repairs have no lines that leave stock, and drops every step whose name holds `operation.custom_`. The steps in question are called `operation.custom_..._stock_draft_take`, so the test stays green when they are there. It proves how the operations are named, not what its title says.
Cure, one of two:
1. Better: set it up. In (d) and (e) lines with item, quantity and place, `declareLineStock`, the two steps on "Hand over" and "Give up", and for (d) "Take back Hand over" on an action that leads back to the stage before. Then assert 3/0, 2/0, 3/0. What then truly cannot be done is the result, with its refusal.
2. Smaller: record and tests say what was tried. This company left the stock step out; steps that do it exist (name LOST-UNIT-1B); whether they fit a sale of a thing at home was not tried. Take "no block does it" out, take the request for a new step out of item 9, and correct "or writes them off by itself" under "Missing most".
Either way: put the unit test right or take it off, and the two comments "CANNOT BE SET UP" in `blocks-proof-hire.test.ts`.
What I did not prove: that the steps fit (d) without a change. "Take back" is offered only on an action that leads from the stage the first one reached back to the stage it started from; this company's "Take back" leads to a third stage, "Taken back".

## Shoulds
- S-1. "What stays closed", (k): "a formula that says what an empty value counts as" reads as if a plain IF were open. The IF itself is closed (`addDerivedValue`: `kind=choose`), and the formula of (k) is one. Say "a formula with IF".
- S-2. Item 5 begins "No step of an own record moves goods". By the same steps an own record can take goods OUT. Say "moves goods between two places", as the test's title does.

## The first read's points, one by one
- M-1 (the headline): cured. On top it says that no signed-in owner can set up any of the eleven today, and not to promise them. The list by row was held against `STAFF_KINDS_NEVER_OPENED`, `STAFF_KINDS_AFTER_OWN_REVIEW`, `STAFF_PARTS_CLOSED` and `onNoForm`, starting from the drafts of the helpers: every row is named with something that truly closes it, and nothing is called closed that is open. Only the wording of S-1.
- M-2 (the sold thing in stock): the facts are cured. Stock is asserted 3/0 after the sale, after the taking back and after the second sale, and 2/0 after the adjustment. The reversing is honestly called not tried. What was added beyond that is M-1 above.
- S-1 (f), S-2 (the words about billing, with their test), S-4 (each device above its own questions, answers and remark), S-5 (a draft transfer lets Send go on; 10/0/0), S-6 (80 days, no longer red by chance) and S-7 (three things, 4 of each): cured.
- S-3: item 8 has a test that holds; the test of item 9 does not hold (M-1).

## Looked at and found right
- RULE ZERO: the difference changes nothing in `packages/`, `apps/` or `db/`. No migration, function, login, right or table.
- The count of refusals (14) and the record's length (68 lines) agree with the files.
- `transferPosted` is refused for the reason it names: a built-in transfer is no record type with stages of the company's.

## For the owner
Nothing to decide here.
