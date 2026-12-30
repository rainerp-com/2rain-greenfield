Verdict: REVISE
2e717081336d6c9a390472bf48b65b687c95826d

Read by git only, everything since 980331bd0c, with the functions written again compared line by line with their last text on main b4d5630f7b. Nothing was run; whether the tests are green is the lane's word.

**Which parts are whole**

| Part | State |
|---|---|
| Wear table | whole; **nothing to change, this part alone would be ACCEPT** |
| Boxes and "Filed" | works from page to ledger with tests, but not finished: two musts below, no new record, the two new tables are not in the schema snapshot nor in the tenant list (`tenant-completeness.manifest.json`), the new buttons not in `design-writes.test.ts`, no controls |
| Code with two sides | only in the database; the mark can be set on no page, no test. The changes in 0408 look consistent, but are not judged here |

The commit is called slice 1 and means the wear table, but the same branch and the same migration hold parts of all three. So this branch must not land on a yes for slice 1. The lane can go straight on with slice 2; no separate round for the wear table.

**RULE ZERO: kept.** The form is a saved report, the returns a list, filing a button, tested on a made-up type "Harbour logs". The step knows no box, form or rate. Opening the rows behind a named line works for every source.

## Wear table
- 200.00 x 20 % x 1.5 = 60.00 by the proposal, 40.00 by version 1. Every pair of days has exactly one row, also from 2034 on; "left out" stays 0.5. A missing day acquired is refused.
- Version 1 is untouched. `ccaPoolYear` no longer picks a table by itself: the caller names it. Nothing in the product calls it, so nothing claims or books.
- The list says "a proposal", the address, the day, and that the page itself was not opened.

## Musts (both in boxes and "Filed")
**1. A form over all tax offices can be filed for one of them, with wrong boxes.** `boxesOf` runs the form as it is; the chosen office goes only to the database, which checks one box, the owed one. The refusal "holds something of another office" works only when the other office had tax in those days. Example: one sale of 100.00 with tax A at 10 % (office 1); the company also has a number at office 2, whose tax C was not used. The ready form shows "Sales without this tax 100.00", because the sale is without tax C. Owed is 10.00 on both sides, so it is filed, and that 100.00 is kept for good and handed in. The design promised a refusal.
*Cure:* the step reads the form with "tax office is the chosen one" added to its conditions, as `behindLine` already builds conditions, so no form can bring another office's rows. Test: two offices, the second without tax in those days, the ready form.

**2. The next return gets slower with every return filed, until it no longer opens.** For any period after a filed one, `tax_rows_of` takes in all entries of all filed days again, only to find the late ones, and works out every row of them. For each tax line it then goes through all of `borne` (the join `weights`, grouped per line, over a list without an index). Worked out, not measured: 500 papers of two taxes a quarter and eight quarters filed is 9,000 lines times 9,000 rows, 81 million comparisons, in a report that may take 5 seconds in all (`REPORT_READER_POLICY`). The filing asks for these rows several times over. The figures stay right, but the form stops opening for an ordinary company after a few years. The design promised a measurement; there is none.
*Cure:* of filed days take only entries that no live return of that office holds, plus those held by a return that is asked for. Add the weights up once per entry, tax and code, and join them. Measure 10,000 papers in one period, and a small period after three filed years; both in the record.

## My two design musts
- **Every row held, not only taxed ones: cured.** Entry and office are the key among live returns; an untaxed sale that comes late stands in the next return; papers from before the first return are named; the fingerprint is over all rows and is worked out again under the lock. Open: must 1.
- **What "owed" is compared with: cured.** Filing entries and their opposites are in no row. 14.00 owed with 3.00 paid by hand files 14.00 and leaves the 3.00 on the account, by name, and the next return does not meet it. The form's figures are read between two equal fingerprints. One rest: see "brought over" below.

## What was asked
- **Two press at once:** right. The company row is held FOR UPDATE before anything is worked out; the second finds the days filed or the answer changed. The same form twice files once. All in one transaction, so a stop in the middle leaves nothing.
- **Late paper:** counts on the day after the last filed one, with its own days beside it; the filed quarter's live form does not move.
- **Undo:** last one of the office only, entry turned back through the scheduled row as in 0402, entries free, return stays on the list. By any other door the entry cannot be turned back.
- **Closed month:** right in code, for filing and for undo; a closed quarter is filed with a later day. **Not tested.**
- **Another company, no right:** nothing comes out, one sentence for all three cases. Papers a person may not open keep the amount and lose the name.
- **Rates or treatments in code:** none.

## Shoulds
- **"Brought over" can never be in a return.** It stands on the day before the books start, and a return cannot begin before that start. So the choice to count it is dead, and it is not named either; it shows only as what stays on the account. Example: books start 1 February with 40.00 tax of January; the first return leaves the 40.00 out. Name it on the first return, or let that return count it.
- **Two taxes of one office:** 300.00 sold with both shows "Sales with this tax 600.00" (the test says so). Right as rows, but not what a form wants. The ready form should say: take the sales boxes for one tax each.
- **Tests that are missing:** a closed month; a credit (the test is called "a void and a credit" and makes only a void); a paper the reader may not open; one paper with two codes whose tax does not split evenly; "profit when paid" unmoved by a filing. Then the controls: held without tax, by hand, late, the fingerprint, the other company.
- **The fingerprint's order** leaves out the amount. Two lines by hand on one account and tax in one entry can change places, and somebody reads "changed" for nothing. Add the amount.
- **The live form of a filed quarter** gains rows "without this tax" when the company later takes up a new tax at that office. Say in the record that the kept boxes count, or take a tax only from its first day.
- **The wear list is offered in every company with books,** and does not say whose tax law it is. Put the country in a column.
- **At the join:** number 0408 is also taken by CLOSE-LIST-1 and WEAR-1. Filing goes through the journal's Post with the company as its record: with CLOSE-LIST-1 a "ready before" on posting a journal would be asked for a company, not a journal. Decide it there, and add the two presses to its list of doors. CURRENCY-1 also writes `open_item_post_account_plan` again.

## For the owner
**The list in the record is the old one from the design. It has to be made new before slice 2 is final:**
- For the runtime login, five functions: `tax_return_review` (what filing would do), `tax_return_undo_review` (what taking back would do), `tax_return_apply` (files or takes back, one entry; it stands in place of `tax_return_file` and `tax_return_undo`), `tax_return_did` (what my own press did), `tax_return_companies` (where I may file).
- For the module login, two: `tax_source_rows` (the tax of the books, line by line) and `tax_source_returns` (returns with their boxes).
- Two tables no login reaches: `tax_returns`, `tax_return_entries`. One check on the ledger: the entry of a return is turned back only by taking the return back.
- Written again, and not in the list: `tax_settings_read`, `stock_bills_taxed`.
- No new right. But whoever may read the posted books and post journals in a company can file a return there and take the last one back.
- The wear table needs no yes: no function, no right, only a list to look at.
