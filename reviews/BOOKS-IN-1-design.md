Verdict: REVISE
eaa6183d51d76ae6209409399b9bfb605b4ea829

Read: the design, its brief, BOOKS-PLAN, the brief of BOOKS-START-1, the records of IMPORT-BOOKS-1, EXCEL-IN-1 and FIRST-STOCK-1, and today's code (the writer in 0326, its plan in 0407, 0106, 0154, 0155, 0170, 0187, 0191, 0204, 0248, 0309, 0310, 0318, 0344, 0381, 0402, 0404, 0406, the step catalogue, the file jobs). Nothing was run. Names and numbers are invented.
The road is right: one block, one writer, IMPORT-BOOKS-1 widened, no page and no program's name. The faults are where old books meet what the ledger already guards. Part 1 may go on with must 1; musts 2 to 7 belong to part 2.

## Musts
**1. A journal that was turned back can never come in again (part 1, "The same file twice" and "Two at once").** "Comes in anew, as today" works only because a record taken back is archived. A turned back journal is not: it stays, posted, with its number and day (0402 changes no record). So `checkWhole` finds it live and says "is there already". 1,000 journals come in on the wrong account, are taken back, the file is corrected: all 1,000 are refused. The ID "from company, type and key" would hit the old record too.
Cure: a record whose entry was turned back, or whose paper is void, counts as gone wherever the file asks "is it here" (the step says it, as `gone` does for papers). The new one gets an ID of this import, as ruled for EXCEL-IN-1; a second press of the same import still finds its own. Test: in, back, corrected, in, back, in.

**2. Taking back an Opening is an opposite that no guard knows (part 2, steps 3 and 4).** The register refuses to undo a cost that is in service, but sees an opposite only by `reverses_entry_id` or by named reasons (`fixed_asset_source_guard`, `fixed_asset_entry_stands`). Only the kind `reversal` may carry that link (0154). Example: balances with a machine of 8,000.00; the machine is registered; the balances are taken back in one press. The cost leaves the books, the machine stays and goes on wearing. And the cost of an Opening that was taken back can still be registered.
Cure: the opposite of an Opening, and a month's opposite on day C, carry the link to their first entry, so today's guards see them (one check in the table is widened). The review of "take back" names what holds it: "Machine 14 is in service from this cost: withdraw it first." Lines of a finished bank reconciliation are named in the same way.

**3. Moving over can shut a company out of stock in the books for good (steps 3 and 4).** `stock_enrol_company` (0170) refuses for ever once ANY line stands on the stock account or the account goods wait on, also when it nets to 0.00. The design treats these accounts as held by stock, but before the company chose them they are ordinary accounts. Example: Harbour Supply brings its balances with stock 12,400.00, then wants stock in the books: "liveEntry", for ever, also after taking all back. After the choice the opposite happens: the writer refuses every line on them without a claim (`ledger.originClaimRequired`), so history with stock is refused.
Cure: before the yes, steps 3 and 4 ask when the list names an account of kind stock and no choice was made: "Will you keep stock in the books? Then choose its accounts and count first; afterwards it is no longer possible." Whoever says no goes on, with those words. After the choice, history (and only history) passes without a claim, always with its opposite. The same for the account goods wait on and for price differences. Not wanted: loosening 0170.

**4. Step 3 has no way through for ordinary old books.** It refuses until an account of papers holds what the file says, but some can never hold it:
- A customer paid 200.00 too much: receivable is 1,300.00 in the file, the open bills are 1,500.00. "Open when the books start" is offered only for papers of the debit side (`open-item-row-step.ts`), so the 200.00 cannot come in. The kernel takes both sides already (0155). Cure: offer it for credits of customers and suppliers too.
- Customer deposits, customer credit, supplier credit and supplier prepayments: no opening paper can write them (0155, 0326), and our own starting chart has 2300 "Customer deposits". 2,000.00 of deposits stops the whole move. Posting them as a sum is no cure: nobody could ever take them down again. Cure: the review says so, and the person says "2300 in the file is this account here" and picks or makes an ordinary one (other current liability or asset). An account's kind is fixed for life, so step 1 must say this before it makes one.
- More than 200 accounts: a record with lines and a journal end at 200 (`ledger.lineCount`, LINES-AT-ONCE-1). Cure: the Opening and each month take as many lines as the file has, or stand in several entries under one yes, and are taken back as one.
Test: a list with all three.

**5. History given as "what moved" is wrong for every month, and nothing notices (step 4).** Movements from 1 January do not hold what stood there on 1 January. Bank 4,000.00 on 1 January, +500.00 in January: the old list says 4,500.00 on 31 January, the books say 500.00. A file of movements has no list to compare with, and "the last month is the difference" quietly takes the 4,000.00 into June. The promise "equals the old one for every month" is then false without a word.
Cure: a file of movements must bring the balances at the start of its first month (a column or a second list); without them the step does nothing and says so. They are part of the first month's entry. "Where each account stood" needs nothing more.

**6. "Equipment brings no cost twice" does not hold (step 3).**
- The register takes one posted line as one machine, whole (0191, unique). Twelve machines on one line of 96,000.00 become one machine or none.
- Wear starts anew: a machine of 8,000.00, worn by 3,000.00, cannot go into service before day C and is written off by 8,000.00 again: 11,000.00 on a cost of 8,000.00.
Cure: an account may stand on several lines of the list with a text each (one for each machine), whose sum is the account's. Until the register can take "worn already" (say it in WEAR-1's brief), a line of an Opening is not offered to it and is refused there, in words. The wear itself is not for this piece.

**7. The list of who reads history, and the owner's list, are not whole.** "Four lists leave it out, statements have it" misses:
- The cash basis (0404): a month of history is one entry with money and everything else in it, so all of it is "money nobody can sort" in January, and again the other way round in the month of day C. The cash flow statement (0310) does the same.
- The tax report shows it under "opening" by the entry's kind (0318); the goods-waiting check does the same (0248).
Cure: one table in the design: every reader of entries or balances, and for each "has it", "leaves it out" or "one line: from the old books, not told apart" (cash basis and cash flow: the last). A test makes a year of history and asks every one of them for January, for the month of day C and for the month after.
The owner's list must say in plain sentences what today stands only as "part 2, below": the ledger will take entries dated before the books start, and lines on accounts that only papers or stock may write, for history alone, never without the exact opposite on day C, and only from `ledger_apply_opening`; and it must name every reader that is said anew.

## The two questions, as rulings
**1. History stays inside the ledger, as a pair that is gone on day C.** Every report has it at once, and a second source would have to be taught to each. Conditions: musts 2 and 7; the check at commit covers every opening entry not dated day C (it has exactly one opposite, line for line, same company and currency, on day C, written in the same transaction); both have a reason of their own, by which readers know them, never by the kind alone; pages call the second one "Old books, taken out again".
**2. Each journal is turned back on its own day.** Then each month is as before the file. Those whose month was closed since stay and are named, with one more press: "Turn these back on …", one later open day for all of them that the person names. Never the later day in silence. A journal somebody turned back already counts as done. One that has its own "Reverse on" day cannot go this way (0402 refuses): it is named with that day.

## Shoulds (one line each, no new round)
- **Approval.** A typed journal has no second person's yes today, only the poster's own, so one yes over all of them passes nobody by. "Issue it" is not offered for a type whose Issue waits for an approval, as a move is not today; such papers come in as drafts and the page says so.
- A journal type without marks has no posting digest and no review today (0326: both only with a mark). Bind the yes to the company, day, currency and lines there too.
- Step 3's yes is bound to what the accounts of papers and stock held, asked again under the lock of the company's row: two people, or a paper that comes in between, change nothing in silence. The same lock makes the second Opening of a currency wait and then be refused.
- After step 3 one more old bill of 300.00 can still come in or be voided by its own page. Do not forbid it; steps 2 and 3 then say "Opening balances is 300.00 and no longer 0.00".
- A list in the home currency with an account in another one does not balance for each currency: refuse it in words and name the account.
- Step 1 taken back: an account cannot be deleted; unused ones go out of use, used ones stay, by name. Say it before the yes.
- Two accounts of receivable in the file: the papers go to one (`ledger.ambiguousRole`). The "this account here" of must 4 answers it: two of the file onto one of ours, summed.
- For the owner: who moves on 1 July gets January to May, not last year. The reason holds; tell it in the list, and hold the brief's "a year of history" to books that start on 1 January.
- BOOKS-START-1: its one yes covers its own proposal; each file keeps its own yes here. Write down what each step takes (rows, answers, totals) and gives back (what came in, how to take it back), pasted rows as well as a file.

## Looked at and right
One writer for every entry, with its closed months, sides, accounts and companies; no new right or role; the 50 rows without lines stay; a record, its lines, its entry and its mark in one transaction; opening stock is booked on day C (0309), so the comparison of step 3 holds once stock is counted; "opening balances" returns to 0.00 in the design's own figures; from day C on, history changes no balance, and the result of a month and of the year comes out right; books start cannot move once an entry stands (0074), so day C is fixed.

Order: part 1 with must 1 as slice 1; steps 1 to 3; history last, as a slice of its own.
Not read: the full text of FIRST-STOCK-1's code, the pages of the block, the reports of batch 289 to 291.
