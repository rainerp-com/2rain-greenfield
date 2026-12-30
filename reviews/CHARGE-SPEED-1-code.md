Verdict: ACCEPT
4bc7c31fd7be61830cc195ef466d6e51b030daa3

Read with git only, `de8ad33ed9...4bc7c31fd7`. Nothing was run, so everything below comes from reading the code, not from a test of mine.

## Musts

None. I found no way in which a row gets a figure, a name or a refusal of another row, and nothing that Generate books or drafts is worked out differently.

## Shoulds

1. **The new test compares the code with itself.** `test/postgres/charge-speed.test.ts` asks the new code for each record alone (`askingAlone`) and then for the page together. It holds no fixed amount. That proves "together is the same as alone", not "the amount is right": an error made in both ways would pass. Fixed amounts are held only by older tests, mostly for one record at a time. Cure: write the expected total, billed and unbilled amount for each order of the page into the test.
2. **Kinds of record the new test does not have on a page:** packages, minimum days, calendar months, part returns, extended time, sold or lost units, taxes, another currency, another company, a fee that goes with the time, one credit note over several invoices. Most useful first: a credit over two invoices of two orders, a part return, and a record in another currency.
3. **No test of the rights on a page.** The row is now read with others (`rowOnPage`, `module-runtime-interpreter.ts:27774`). By reading it is right, but no test has a person who sees only own records, or who misses a field right, look at a page in which some rows are closed to them. Cure: one such page, and the same answers as one by one.
4. **The time limit in the middle of an order with lines is not tested.** `ready-to-bill-refusals.test.ts` stops the clock for records without lines; the new test only holds the clock still. `chargesSoFar` takes a clock as its third argument, so the test is short: the first order whole, a later one "Open this record", never a sum of some of its lines.
5. **A failed shared question is told to every row that asked it.** If the database refuses one set read, all waiting rows say that the charge could not be worked out, where before mostly one row did. Never a wrong amount, but a whole page can go blank for one bad row. Cure, when it happens in practice: ask again row by row.
6. **A page could wait for ever if a row ever asks two set questions at once** (`charge-page.ts:103-116`). If a row waits on two questions and another row waits on a third, then after the first answer nobody is running and nobody starts the next question. No code does this today, so it is no fault now. Cure: go on with the next question when nothing runs after waking, or refuse a second wait of the same row.
7. **The margin is thin.** The record measures 1.93 to 1.98 s for a page of 20, with a limit of 2 s. On a slower machine the last rows say "Open this record". That is honest, and the next look begins with them, but "a page of 20 whole" should not be promised.
8. **The record says the faster setting is "for this read alone".** It holds until the transaction ends (`charge-so-far.ts:1758`), so other reads of the same page view that follow in the same snapshot have it too. Speed only, no figures. Correct the sentence.

## Checked and found right

- **Keys.** A set read hands each row only the answers to its own keys. Credits and hand-made invoices are divided over the rows by customer and by own line or own mark, the same conditions as the single question had. Stored charges go by record and revision, supplied lines by line and revision, corrected dates by record. An empty key stays its own group. The order of credits, used units, parts and left-out lines is kept.
- **Bounds.** No limit now counts over the whole set. The old `LIMIT 1` became a question whether one exists. A page asks at most 25 lines, or one record alone, at a time; the database functions take 50 records, 200 for used units.
- **Rights.** A row is read with others only after the right to it was decided for that row, and only with rows of the same release, question, own-records rule, company and archive rule. A question over several companies, or one with totals, is read alone. Field rights and rights to linked records are still decided for each row. A closed row says "not found" as before and changes nothing in another. Everybody outside the charge page gets exactly the read they had.
- **The same moment.** One read-only snapshot for the page, as before; "today" and the company's calendar are taken as before.
- **Failures.** A line that has no time left makes the whole record say "Open this record"; there is never a sum of some lines. The first record is always finished. Rows take turns in one chain, and the one whose turn it is always gives it on, also after an error. I found no two rows that wait for one another.
- **Generate.** It is touched only where it shares reads. It has no page, so each read is asked alone, on its own connection and after its lock. The locks, the checks on fresh rows and the reasons to stop are the same.
- **Controls.** The two new ones are each red for their own reason: a row given all keys, and an invoice counted on another order. The 494 existing controls that change these files still find the text they change exactly once. The two new ones change program code, not migrations, so the counted list of migration controls stays as it is.
- **CI lists.** Suite 866 stands in `ci.yml`, `package.json` and `run-matrix.sh`; the unit file stands in `package.json`, the producers list and the hygiene test, in the same order. Complete, none lost, none double.
- **RULE ZERO.** No type or trade is known by name in the code; orders and units with names stand only in tests. No names of people, other products or private projects.

## What the claim "no difference" does not cover

The old code beside the new was compared outside the tree, so nobody can repeat it from the repository. By the record it covers 472 rows of pages and 396 single answers, mostly of the new test and the ready-to-bill test. It does not cover: packages, months, taxes, another currency, another company, a person with fewer rights, a reached time limit, a failing read, what Generate drafts, and the code of batches 290 and 291.

## For the joiner

- **Conflicts with 290 (398594f830) and 291 (72f0d2a587):** `ci.yml`, `package.json`, `run-matrix.sh`, `reachability-producers.ts` and `module-runtime-interpreter.ts`. Neither batch changes the billing and charge files, so I found no place where a merge without a conflict gives a wrong figure.
- **The interpreter needs care.** Both batches turned the read of one record into a read of several. Keep their form, returning a list: a page row that is absent gives an empty list, a page row that is found gives a list of one, and the refusal with totals stays.
- **Add one guard there.** `rowOnPage` must step aside when the request asks for further records (`besides`) or for open or own totals. Otherwise such a read would return only its first record, without a word. Nobody asks that inside a charge page today, so it is a guard, not a repair, but it only has to be written in the joined code.
- **Suite number 866 is taken** in 290 and 291; 291 goes up to 877. Take the next free one and make all derived lists again.
- **Run the declaration build once** after the join: exported functions need named return types.
- **One full CI run on the joined code is needed.** The record says that not every test file was run again after the last change to corrected dates. Look above all at the charge, ready-to-bill, credit and Generate suites.
