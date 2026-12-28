Verdict: REVISE
00f0dc77975cca09e2271021cb00b3161a06c5d2

Read only, with git. Nothing was run: "red in January" below follows from the code, it was not seen.
Reviewed: `git diff d11d42a25 00f0dc779` (16 files).

## The answer
"39 of the forty pass, the first ten in a row by clicking" is not true as written. The figures asserted are the text's figures and I found no wrong one. But:

| My count | | Tasks |
|---|---|---|
| Proven by clicking in the real sign-in | 17 | 1 2 3 4 5 8 9 10 12 15 16 17 33 34 37 38 40 |
| Proven another way | 21 | 6 7 (half clicked: the design is not), 11 13 14 18 19 20 21 22 23 24 25 26 27 28 29 30 32 36 39 |
| Not proven as the text says | 2 | 31 (the prepared draft is never issued), 35 |

Of the 17: in 4 Nora does Priya's task, in 8 and 9 she does a part of it, 15 needs an installer's command.
"Another way" is a call of the operation gateway by a seeded person (`runtime.operationGateway.invoke`), with the rights given as rows. It is no page and no page's form, a few posts excepted (18 its undo, 31 its email). The record says so ("S"); its headline does not.

**The one that fails: 35.** No act takes a finished frame out of stock into our own equipment (`fixedAsset.costLineRefused`, tasks-making-frames.ts `oneForOurselves`). It is done by hand: an order to ourselves that is never billed, a journal of 96.90 from 5000 to 1500, that journal put in service. 96.90 is right; 4.04 is read from the plan of the next month, not posted. The record calls it "waits for the accountant", which is fair.

## Blocking

**B1. Two of the four new tests depend on the day they run. One is red all January, the other on 1, 2 and 3 January. Today is 28 December.**
- `test/helpers/forty-again-month.ts:292-296` (`depreciated`) opens "General ledger detail", fills only "Through" with the last day of the month before, and presses "Run report". The page has filled "From" itself with the first day of the running fiscal year (0106_ledger_report_reads.sql:78-79 `since_day := coalesce(since_day,fiscal)`; ledger-report-read-model.ts `output.inputs[1]!.value = meta.from!`; the form sends it, component-registry.ts:11397). In January 2027 that is From 2027-01-01, Through 2026-12-31. `ask.from > ask.asOf` returns `hidden`, there is no table, and `lines!.rows` throws. Tasks 38 and 40 and the end of the month are then not proven.
- `test/helpers/forty-again-ten.ts:435-441` (`linesOnEquipment`) opens the same report with no dates. Day 1 is today less three. On 1, 2 and 3 January it lies in the year before, so the bill's two lines are not listed, no loader goes in service, and "take back asset 1" fails. Tasks 6 to 10 then do not run.
- Tried to disprove: the fiscal year starts in month 1 by default (0073:47) and no test helper here sets another; the lane's own `balances` handles "Prior years" on 2 January, so it knows the year turns. `againstBudget` fills both dates and is safe. "Book the months that are due" is safe on a last day: the review takes the earliest open month first (0378).
- Cure: fill "From" too, before "Run report": `on(1)` in the month, `day(1)` in the ten (with "Through" today).

**B2. Six rows of the table say more than was run, and what an installer must open is not said.** For a lane whose product is the count this is the substance. The brief: "set up as a company would, only by Customize and the ordinary pages"; "never call something a pass that was not run".
- **15, "PASS K"**: `forty-again-repair.ts:96` calls `setStaffPart(shop.f,'open-kinds','takeOffFiles')`, the installer's command on the database login. Without it nobody can take a photo off. It stands in a comment, not in the record.
- **36, "PASS"**: `tasks-books-days.ts:1070-1078` asserts that posting the count is refused, then opens `stockDifferences` the same way. Not in the record.
- **31, "issued and emailed once by Theo"**: the draft prepared on day 20 is read and then removed (`tasks-rental-days.ts`, `monthlyBill`). What Theo issues and emails is another draft, made by his own press of `billing_generate`. Issuing a prepared draft is clicked elsewhere (`owner-clicks-ready-to-check`, by the owner, another price), so the block works; this task was not done.
- **39, "PASS"**: the text says Priya prepares, Nora presses. Every step is Nora's (`w.did`, whose default person is the owner). Priya's box "prepareMonth" exists and is tested in `role-shared-month`.
- **6 and 7, "clicked here by the person named"**: the task is "Design a list of machines and a Hire" and "Design a Job". Both designs come with the installed release (`initial: threeInOneInitial(TEN_STEPS())`). Clicked are the machines, the prices, and a job's stages. Like designs are clicked by other tests (`owner-clicks-rental`, `-contract`, `-repair`); the record does not name them.
- **All ten retested tasks** (4 12 15 16 17 33 34 37 38 40) stand on a design put in the same way. Parts of it a signed-in owner cannot make live today: `declareFileImport` (4) is on the list the installer's command itself refuses (`STAFF_KINDS_AFTER_OWN_REVIEW`); `finishedGoods` (33) and `goodsBack` (the undo of 16 and 17) wait to be opened by name. The older TASKS-* records have a column "Closed parts used"; this one dropped it and says it in one sentence, for the first ten only.
- Tried to disprove: every part is the draft of a form of Customize, so RULE ZERO holds; the forms exist and a company can use them once opened. That is why this is a matter of saying it, not of the product.
- Cure, records only: put the column back (closed today, and who opens it); 6, 7, 15, 36 and 39 become "OTHER SET-UP" with the reason; 31 too, or let Theo issue the prepared draft of a second place; the headline gives clicked and not clicked apart. For 39 a run with Priya matching would make it a plain pass. No other test needs to change.

**The headline "first ten in a row by clicking"** needs the same care: the six steps of task 2 are clicked in another company, the designs of 6 and 7 are not clicked, and the 120.00 of task 8 is booked in another database (`forty-again-month`). The rest of the ten is clicked in one database and its books add up: 28,910.00, 400.00, 1,440.00, 28,800.00, 850.00, -400.00, -60,000.00.

## All forty
C = clicked by the person named; C* = clicked, with the remark; O = another way (operation gateway); N = not proven as the text says. "Asserted" = figure or fact checked in the test.

| # | Mine | Record | Asserted, and remark |
|---|---|---|---|
| 1 | C | K | 60,000.00 even; no Reverse button, the opposite journal is the undo |
| 2 | C* | K | six steps, one approval each, in `starter-install`; place, items, accounts in the ten |
| 3 | C | K | four at once; Ilse refused by list and address, role away and back (`tasks-books-people`) |
| 4 | C* | K other | ten made, row 7 and row 11 named, taken back; by Nora, Priya is offered nothing |
| 5 | C | K | 28,800.00, 31,200.00, two journal lines; the register is read only in the O test |
| 6 | O, half C | K | 120 / 480 / 1,200 and 30.00 clicked; the design is not |
| 7 | O, half C | K | Draft, Open, Closed clicked; the design is not |
| 8 | C* | K other | 850.00, 1,440.00; 120.00 and 1,320.00 in another database; Nora adds the suppliers |
| 9 | C* | K other | booked once, L-1 refused by name, freed, booked again; 270.00 is typed, not worked out |
| 10 | C | K | 400.00 / -400.00 on 2500; "L-1 reads as out" only in the O test |
| 11 | O | S | 1,240.00, once, again after a cancel |
| 12 | C | K | 20 and 5, 16 and 4, nothing; by clicking 4 is a second work order, 5 changed to 4 is in the O test |
| 13 | O | S | 468.00; Omar gets no yes |
| 14 | O | S | 270.00, 130.00 back, 0.00 |
| 15 | C* | K | two photos, one off with a reason, back; after an installer's command |
| 16 | C | K | 356.00 and 8, 468.00, back, again; Nora's page is read for the stock |
| 17 | C | K | 2 / 104.00, bank -104.00, all undone, again; all by Priya |
| 18 | O | S | one yes: job done, L-1 in use |
| 19 | O | S | 3.00 hours, note, own list |
| 20 | O | S | 104.00, 52.00, 0 and 1 on the shelf |
| 21 | O | S other | 980.00 by Priya, 1,450.00 and 1,020.00 by Nora |
| 22 | O | S | 14.70, 23.10, 491.40 |
| 23 | O | S | 270.00, 390.00 without the pause |
| 24 | O | S | 373.00, owes 0.00 |
| 25 | O | S | 409.50; 58.80 and 23.10 |
| 26 | O | S other | 190.00, 142.50; Priya, not Ilse, enters the hours |
| 27 | O | S | 12 over, 24 left, 1,512 |
| 28 | O | S | day 16 nothing, day 17 1,230.00, once |
| 29 | O | S | 328.00, bank -45.00, case closed |
| 30 | O | S other | 83.00 on the goods, no price difference |
| 31 | N | S | one draft of 160.00 on day 20, not twice; another draft is issued and emailed |
| 32 | O | S other | 1,500.00, 30 %, 3,500.00; more than 100 % refused |
| 33 | C | K | 5 / 484.50, 96.90 each, one press, undone, again; the company switch for numbers is set by a function call, its page exists |
| 34 | C | K | 1 owed, 0; 1,240.00, 387.60; one back 930.00 left; again |
| 35 | N | waits | by hand, see above |
| 36 | O | S | one kit, 23.10 on 5200; after an installer's command |
| 37 | C | K S | 540.00, 1,230.00, 1,770.00, bars, a figure opens; clicked with the machine typed on the invoice, by the booked machine in the O test |
| 38 | C | K S | clicked with smaller figures; the text's month in the O test |
| 39 | O | S | 1,043.00, 1,230.00, 14.50, 30,398.10; by Nora alone |
| 40 | C | K S | closed, late bill refused by name, reopened, 300.00, closed; smaller figures clicked |

## The deleted lines: nothing lost
906 lines go, almost all in ci.yml. I compared both files as data: the four PostgreSQL jobs have the same steps; the shards are the old 839 and four new ones (840 to 843), each once. package.json only gains four. In `tasks-rental-days.ts` the report reader of task 37 moved into a function and its assertions stay; three more were added.

## RULE ZERO
No product file. No hand-made page, no type-specific wire: every new part is a form's draft (`draftReport`, `readyList`, `role`).

## Product faults the lane found (its findings A to G; no wrong figure)
A role adds no customer or supplier (4, 8). A role cannot let a customer in the first time (9). Undoing a finish offers five frames as "EA" (33). A line with its account and no posting role is refused with a code (5, 8). "Stock by item" and "Void" are offered and then refused (16, 10). Wrong words when closing again (40) and archiving a Ready arrival (16). Codes and IDs instead of words (1, 5, 12).

## Filed
- `tasks-rental-days.ts:928-940`: one sentence in order became five separate matches; customer, place, period and amount need no longer stand in one row.
- Fixtures the record does not name: the sign-in counter set back by SQL (`aQuarterLater`), the booking clock replaced (`bookingClockBack`), the switch for numbered goods.
- 5 and 10 by clicking: read the register and "out" as well.
- Row 1: the text says reverse; "OTHER SET-UP" would be exact.

## Not read
The database never ran. Not read in full: `starter-install` after its six steps, `tasks-books-world`, `tasks-making-world`, `tasks-books-days` before task 30 and tasks 38 and 40 in it, `tasks-rental-sign`, `tasks-books-import`, `tasks-refused`, `tasks-rental-refused`, the design files of the three shops. The lane's times, click counts and gates are its own word. Which closed parts each S task needs I took from the older TASKS-* records, not from a check of my own.
