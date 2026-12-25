# SALES-TAX-T8 — the tax report, and its tie to the books, by bill date

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/SALES-TAX-T8` from `packet/BATCH-270` `50bda0f31`. Critical: money and rights; one full review is owed. Every rate, name and number in the tests is invented (tax A 10 %, tax B 4 %). No question for the owner: no new role, permission, ledger role, account or tax rule. Nothing is posted, filed or sent.

## What there is now
1. **"Tax report"** in the account menu: company, from, through; when empty, this business year to today. By the accounting date of each entry, which is the bill's date. A voided bill stays in its own period and is a minus on the day of the void.
2. **Per currency and tax:** sales with the tax, sales without it, collected, paid and claimed back, difference; beside them, for information, tax paid and not claimed back. January to March, an invoice of 113.99 and a supplier bill of 57.00: A 10.00, 5.00, 5.00; B 4.00, 0.00, 4.00, and 2.00 not claimed.
3. **The tie, for each tax account and currency:** tax stored with the bills + entered by hand + brought over, against every entry of the account. By hand 2.00 to A's account: 10.00 + 2.00 = 12.00, and collected stays 10.00. One account for both taxes: 14.00. Each bill stands on the account its OWN entry used, so a bill from before a change of account still ties.
4. **What does not tie is named, above the figures, in the print and in the spreadsheet:** a bill whose stored tax differs from its own lines, a tax line of a document without that tax stored, a bill with tax or a void without its entry. Two wrong bills that cancel out are both named.
5. **Issued, but not in the books:** counted and listed with `readPostingCoverage`, which nothing called until now. When it cannot count, the page says so.
6. **Each figure opens its rows**, 50 a page, with the total of all; a bill opens its own page. The test opens every figure of a report and adds its rows up again.
7. **Print** as "Who owes us" prints, **CSV** as lists export: a figure below zero stays a number, a name never starts a formula. More than 500 rows behind one figure: refused in words, never a part.
8. **Two currencies are never added:** each has tables of its own.
9. **Too much for one answer** (over 10,000 tax lines or bills in the period): no figure, "Choose a shorter period". 3,000 bills took 0.2 s here.

## Who may read it
Exactly who may read the ledger reports of that company (the owner's yes of 24 December): the same database gate as the trial balance, `ledger_report_access`, asked before the read and again after it. The right in one company opens no other. A document the person may not open keeps its amount and loses its name, twice over: the database leaves it out, and the application's own read of the record is asked for the name. The menu names the page only for such a person, and only where the application puts tax on a type of document, so a company without that part sees nothing new and pays no read for it. Without the right: no entry, and 404 for the page, the print and the file.
**Closed in the real sign-in:** `pilot-composition-root.ts` does not compose it; `composition-root.ts` does for the local demo only.

## Migration 0304 (provisional number)
Two functions that only read, `platform.tax_report_page` and `platform.tax_report_offered`; no table, no older function restated. Undo: take the commits out; no data depends on them.

## Decisions, one line each
- Collected and claimed are the ledger's lines; sales are the bills' stored evidence; the tie compares the two and is never one figure against itself.
- "Sales without this tax" counts only bills that carry a tax answer. A credit of an invoice from before tax carries none and is left out, as its invoice is.
- A bill with tax from before the books started is named as not in the books, not passed over; from the day the books start the report ties.
- A menu entry in the demo's page, not a report query of the release: it would have moved every company's release.
- The CSV needs no right of its own: it holds what the page shows to the same person.

## For the join and the other lanes
- T7A: a supplier bill ties when the claimed part stands in `document_tax_component_totals.recoverable` and is booked with the tax's ID as `qualifier`; a printed figure too, if it is stored there. A hand line that names its tax stays under "Entered by hand" until this page gets a column for it.
- T4A: nothing needed; a changed rule or rate does not reach a stored bill.
- `db/schema.snapshot.json` on the base lacked what several joins of BATCH-270 had added; it is written here from all 304 migrations, so its difference is larger than this packet.
- `golden-renders.json` was recorded again: only the name of the stylesheet changed.

## Controls (`test/evidence/SALES-TAX-T8.expected-red.json`)
21, each run red and restored here: `t8-claimed-not-all`, `t8-hand-not-collected`, `t8-hand-stands-apart`, `t8-own-account`, `t8-currencies-apart`, `t8-void-is-a-minus`, `t8-credit-is-a-minus`, `t8-credit-from-before-tax`, `t8-not-netted`, `t8-without-entry-named`, `t8-without-stored-tax-named`, `t8-gate`, `t8-menu-gate`, `t8-name-withheld`, `t8-one-company`, `t8-never-a-part`, `t8-whole-or-refused`, `t8-print-says-it`, `t8-sheet-says-it`, `t8-minus-stays-a-number`, `t8-closed-in-the-real-sign-in`.

## Gates (sandbox PostgreSQL 16, Node 22.22.2)
@@GATES@@

## Not verified
- No supplier bill entered through a page: T7A. Here it is issued by the engine, declared by the same change members an owner uses.
- The time of a print or CSV with 500 real documents: each is read once for its name.
- When a change that turned tax on is rolled back the menu entry goes; the page's address still reads the older bills.
- `check:reachability` and `check:language-coverage` need a full suite run. The Playwright specs of `apps/web/test/browser` and the daily and full suites on GitHub ran nowhere here.

## Test it yourself
Start the local demo as Manager with tax on an invoice type (SALES-TAX-T2 and T3A say how) and issue one bill. Open the circle at the top right, "Tax report", choose the company and the days, "Show". Read "agrees with the tax accounts in the books", press a figure, press the bill, go back, press "Print" and "Export CSV". Or run `node --import tsx --test test/postgres/tax-report-clicks.test.ts` (2 minutes): it clicks all of this, then plants a fault in the books and reads its name on the page.
