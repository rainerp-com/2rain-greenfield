Verdict: ACCEPT
24eee8f239bc8dff66e376bffb354192e5e0a749

The one full code review of INTERCO-REPORT-1, difference since 7bcda422f3, by reading only (`git show`, `diff`, `grep`). Nothing was run: the lane's counts, its thirteen controls and its figures on PostgreSQL are its own report, and hosted CI has not run.

No defect in the figures, the rights or the snapshot. One sentence on the page says something untrue; it is a change of text and needs no second read.

## To correct before the join
**"On the last day these companies owe each other nothing."** (`noOwed`, apps/web/src/companies-together.ts). The page knows only the accounts the companies set for each other. The shop bills the rental company 314.00 as an ordinary invoice and bill, both unpaid: the pair's accounts are empty, and the page says nothing is owed while 314.00 stands on receivable in one company and on payable in the other. With INTERCO-BILL-1 in the same batch this becomes the ordinary case. Say instead: "Nothing stands on the accounts these companies set for each other. Unpaid invoices and bills between them are not seen here: they still stand in what customers owe and in what is owed to suppliers." The heading above it needs "on the accounts they set for each other". One assertion in the unit test.

## Checked and right
1. **Figures.** A company's column is the answer of its own statement function, called and not written again. Sums are whole cents in exact integers. The pair's two accounts are taken out whole, each side by its own amount; what is left over stands as its own line between assets and liabilities, for each direction, and the sheet balances with it: 4,100.00 + 2,050.00 - 800.00 = 5,350.00, and with 50.00 that does not match 5,400.00 against 5,400.00. Two opposite differences do not cancel each other.
2. **One side only.** An account set or booked by one company only is a difference of the full amount, with "has set no account for it". Two companies without any accounts for each other: nothing is taken out, and it is said.
3. **Income and cost.** Only a linked step whose two chosen accounts are an income and a cost, by the day of its entry; the undoing counts on its own day with the other sign (April: -300.00 on both, 300.00 back). Cost to cost is left alone. The books have no closing entries, so a year's result is income less cost of the chosen days, as in the company's own statement, and "Earnings not yet closed" is one line.
4. **Currency and books not started:** refused by name before any figure. A second currency inside one company is refused too.
5. **Rights.** Asked in the database for every company: the engine right and "Read posted books", in that company, live, on the pinned release and policy. One that fails refuses the whole with NULL. It is asked again after the read. The page answers a company one may not read, one that does not exist and a malformed address with the same status and the same words. The form lists only companies the person both sees and may read; fewer than two: no link and no page.
6. **Other doors.** No file, no assistant tool, no robot, no write: a GET in the local demo only. The real sign-in does not compose it, and a control holds that.
7. **One snapshot.** One statement of the database inside a read-only REPEATABLE READ transaction. Tenant and environment stand in every read of the new functions. Limits of 50 companies, 500 lines and 500 steps refuse in words and never cut off.
8. **Nothing else changed.** `ledger-statement-read.ts` and the statement function are untouched; the company page gains one link. The changed lists follow from the new page.

## Filed (no round)
- All companies are read within the 2 seconds that one statement alone may take, and each company is read twice, the balance from the start of its books. With large books the page will refuse where each statement alone still opens, and "choose a shorter period" does not help a balance sheet. Measure at the join with two companies of a year's entries, and give the page more time if needed.
- The title says "All companies" also to somebody who may read two of three. One neutral sentence, always shown: "Only companies whose books you may read can be chosen."
- A company's own statement says through which day its books are closed; this page does not. The answer already carries it.
- An error while the list of readable companies is asked shows "not available to you" instead of "try again".

## Join notes
- The record says INTERCO-BILL-1 books on the pair's accounts and is taken out. It does not: those papers stand on receivable and payable and count twice in "Together". The page's sentence on papers is true today and stays true until something reads `platform.intercompany_bills`; correct the record. After that join "entered as two ordinary papers" must also cover a bill made with "Make the bill".
- INTERCO-STOCK-1 books only on the pair's accounts and is taken out as it is.
- BUDGET-GROUPS-1: the lines come from the same rows. ONE-SHOP-ROLE-1: its right is not one of the two asked here, so the page stays closed.
- Migration 0353 and shard 730 are provisional; six controls name the migration's file. The count of classified controls, the button list and the schema picture are made anew on the joined tree.
