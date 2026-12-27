# BOOKS-REPORT-1 — Reports on the books and on stock, from the one report block

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request
Branch `packet/BOOKS-REPORT-1` from `packet/BATCH-281` 8ff7509bbb, with SMART-LIST-1's contract commit 2ddd588d78 merged (its list, adda9f3c04, is not). Money and stock are read; nothing writes to either. No new role, permission, ledger role, account or tax rule. Migration 0379 and reader 265 are provisional.
**RULE ZERO, the test.** Which blocks make this? The report block a company has (`addReportRevision`), widened to read any source of `engine-sources.ts`. Can a company build the same without us? Yes: each page below is a saved report made on its form; the clicks test builds one on a type it made itself.

## What the block can do now, for every source
- **Which rows count**, by the one language of conditions; the reader may change the days and choose among answers ("Only some").
- **Rows** by up to 8 columns with sums after a column, or **named lines** in the company's order: the first line that fits takes the row, a line may be the sum of others, or be turned (shown with the other sign). What fits none stands under its own name, never left out.
- **Sorted by what stands against it**: a movement of money by the other lines of its entry. When those stand on both sides and fit more than one line, nobody can say which part was for what: it stands under "Not sorted".
- **Start, movement and end**, the end read from the engine and never worked out. If they do not tie, the page says so. **Two periods** side by side, also for a source of a day.
- One company in a run; each currency and unit apart; one snapshot for rows, start and end; "today" is the company's own day. A page for print, and CSV with the right of today's reports. More than the limit is a refusal in words.
- "Draft as a new report" copies a report. The assistant is shown the same sources and columns and drafts the same member.

| Source | One row | Stood at |
|---|---|---|
| Posted lines of the books | a line of an entry, with account, kind, group, how posted, what it came from, customer or supplier, job, debit, credit, net | Balances of the accounts |
| Movements of stock | so many of one item that came or went, with what for, reason, lot or number | Stock at the end of a day |
| Stock there now; What is free; What is still to be taken | a lot or number at a place, its last good day and value; an item at a place; one need of one record | - |
| Any list of the company, and its lines | one record or one line, with fields of linked records | - |

## Blocks that exist near this one
| Block | What happened |
|---|---|
| `addReportRevision` | widened: a fifth body, `source-report/v1`; the older four keep their bytes |
| The catalogue `engine-sources.ts` | widened, no second one: `stoodAt`, `asks` (a yes or no the reader is asked), `detail`, `names`/`named` (columns worked out only when a source is chosen), `wholeLists`, a refusal with the engine's own words, day and period in `prepare`; `restsAsker` also asks for lists every company shares |
| Conditions | absorbed: our first own shape is deleted; `source-condition.ts` only builds ordinary conditions |
| `declareMonthlyBooks`, the switch for lots | left: they turn on the engine. The cash flow part of the first is gone |
| "What the pick list is made of" | left: the stock engine's own setting of types, stages, day and place (`?pickList=`, owner only, linked from Customize) |
| Grouped reports over records (v1 to v4) | left: charts, pivots and approved measures live there. Moving them over is a later slice |
| `listActivity`, saved views | left: SMART-LIST-1's |

## Made again from the block, hand-made pages deleted
1. **Cash flow statement** (`cash_flow`): `cash-flow-read.ts`, its page and SQL function are gone.
2. **Lots that run out soon** (`lots_running_out`): the list is gone. The switch, the item's days and the yes to an expired lot stay with the stock engine. "Looks ahead" days are now the reader's choice on the report.
3. **Pick list** (`pick_list`): both hand-made pages are gone. Lots, "choose a number", "expired" and the unit note stand in the column "Which". Ticking several records for a list of their own is gone: a reader chooses one record, whose share is that of the whole list. Who may not read everything the list needs gets a sentence and no part.
These are data that fills in the form (`ready-source-reports.ts`); a company saves, renames, changes, copies and takes off its own.

## The reviews and what cured them
Design (12feb8a0b): 1 contract merged, own shapes gone. 2 sums in the database; 12,000 lines tested. 3 stock at the end of a day. 4 the application's own right to the statements beside the engine's. 5 a right for each column. 6 a company's own records are a source, proved by clicks, and a made-up engine runs the whole path. 7 one walk of the design for 1 and for 40 reports.
Code (d649b6060, 1160c2db9): what a line came from and its job ask the lists that name them, so a kind of paper that may not be read is said and never 0.00. An amount is kept with its currency, by one rule for lists and reports. A field two links away asks every list on the way. A part of a source is said to be a part, on the page and in the file. A field may be hidden from a role beside a report that uses it. Also: the minute it was made is no part of the digest; a posting during a read does not part start and end; a line has a place, its name may hold a comma; a column that is gone is named on the form; the reader can open "How it is made"; the file holds the page's notes; a change applied again asks no engine.
Difference (a01653563): "Customer or supplier" asks the papers the name is read from too. **The general test of point 54** (`source-rights-everywhere.test.ts`): in a company with bills, payments and jobs, and in a shop with lots, every right to a list is taken away in turn, and every column of every source is read again: the same figures, or "Not shown to you", or a refusal, or the sentence that a part is missing. It found two faults more, cured: a report over a list all companies share (items) failed outright, and the currency of what lots are worth was told by itself. It runs reports; the same for lists joins with SMART-LIST-1's list.
Found on the way: a person kept to their own records could have read everybody's sums in a report on them. Every list is now asked whole (`br1-own-records-as-all`).
**Point 32 of BATCH-283-NOTES.** A change stores what was chosen and nothing else. The first form of this work kept the columns and names of a source inside the release, so that a later word of ours would have locked a company out; a running release now looks its sources up from its own design. A source or column of ours that changes or goes stops nothing: that report alone is idle, says so, and can be taken off (`source-report-replay.test.ts`: same bytes after a rename, a new column, a missing one and a missing source). A company that had turned the earlier cash flow page on replays to the bytes it had at 8ff7509bbb; the part shows nothing, is offered to nobody new and can be taken off.

## Gates
Types of the whole tree: 0 errors. eslint and prettier on every touched file, `regen-shared --check`, boundaries, language coverage, app release and the picture of the database (379 migrations): clean.
PostgreSQL, green on the merged code: source-rights-everywhere 2, source-report-books 9, -stock 9, -clicks 1, -sql 2 (300 drawn cases against a row by row model), cash-flow 6, lot-expiry-arrival 13, -finish 4, -paper 3, shop-stock-pick 12, -pick-units 2, -expiry 9, -ship 9, pick-sheet 15, -units 1, -booked 6, batch-271-waiting 5, -opening 1, batch-272-menu 7, batch-273-direct 6, batch-277-kind-list 5, -company 4, -places 4, owner-clicks-pick-list 6, owner-clicks-shop-stock 6, monthly-books-clicks 1, own-result 14, -doors 5, -goods 3, -manager 4, -customize 8, the reports of before (report-opens 11, -chart-clicks, -analysis, -v2, -pivot, -bounds, -admission 2, -read-only 3, ledger-report-reads 8), migrations 10, application-grants 4, engine-grants-explicit 6, tenant-isolation 2, view-conditions 8.
Controls run red: the thirteen of this lane, and thirteen of older lanes whose text moved with the pages. Two older ones went: each had a twin that stands (`pl1-stock-without-the-right`, `b271-first-stage-called-off`).
Unit, compiler, integration and assistant files: all 631 run once: the 59 that are no unit files before the code review, 320 unit files after its first cures, 252 after the last; what the later cures touch ran again after them; the compile budget 7 of 7 on a quiet machine. The architecture files on the last code: 459 pass; of the 11 red two were this lane's (three page files not named in `surface-runtime-seam.ts`), cured and green; the other nine stand below.
Red without this lane too, compared at 8ff7509bbb or at 2ddd588d78, not cured here: `standing-authority` (`file_imports`), `customization-two-stage-draft` (size of stage 1), `learn-tour`, `line-host`, `link-start` (`declareClockStart`), `test-lock-observability` (four: `role-papers`, and a lease that root can always write). From SMART-LIST-1's contract commit: `semantic-gateways` (the word "source"), `g16-linked-reads-s2` (`step-due-read.ts`), `refusal-words` (two codes). Four need a real Docker.

## Limits
500 lines in a report, 2,000 rows on a page; a very long period can meet the reader's deadline and is refused in words. Movements of stock tell no cost: only what is there now has a value. A customer or supplier is told for types with open items. Lots and needs are worked out before the snapshot. At the join with SMART-LIST-1's list: `engine-rests.ts` conflicts in one function (keep our branch for shared lists), and `test/helpers/staff-kind-fields.json` is worked out again. **Filed by the reviews and left:** values of lots are rounded one by one (three lots of 10.00 can read 9.99); "this year" starts on 1 January; the 60 days a company once chose for lots are kept but not read; the assistant is shown the columns of every list, which is long for a very large design; the owner's settings behind `?pickList=` and `?lotExpiry=` are still pages of ours; no report can stand in the side menu (MENU-VISIBILITY-1). At the join: `mayDo` is passed to `askRests`, and one last text of `staff_member_closed_part` holds the rows of all lanes.

## Where this stands
Done and pushed: everything above; accepted at 5de33bd85 (a441de9cf). After that only: the sources of a design are an object (two equal offers compare equal again), and the three page files are named in the seam list. Nothing is half done.
Not started: the three slices of a441de9cf (balance sheet and trial balance; who owes us and what we owe; a line that divides two others). The brief said not to build them, so they wait for the owner's word. Next step for whoever goes on: slice 1, two more entries in `ready-source-reports.ts` over "Balances of the accounts".

## Test it yourself
1. Customize, Reports, choose a list, then "Cash flow statement". Save, approve. With 1,000.00 at the start, 300.00 in, 175.00 and 100.00 out, and 400.00 between two own accounts it shows 25.00 and 1,025.00. A rent of 100.00 paid with 80.00 and a loan of 20.00 stands under "Not sorted", -80.00.
2. "Movements of stock": 12 filters in at 58.80, then 5 out. The end is 7; "Stock there now" says 34.30. "Lots that run out soon": a lot that ends in 10 days is there for 14 days and not for 7.
3. Make a record type of your own, and a report on it with two named lines and the month before beside it.

## Reports that accountants and shops ask for (no question stops the work)
| Report | By the block? |
|---|---|
| Income statement, balance sheet, trial balance; two years side by side; stock value now | Yes, now: named lines, turned and compared, and balances at a day with "of the fiscal year of that day". Our own pages stay until a slice moves them |
| Sales by customer or by job | Yes, from posted lines or from invoices |
| Sales by salesperson | Yes, when the company's order or invoice has a link to the person |
| Who owes us, What we owe, ageing by days | After one widening: open bills at a day as a source, with days late as a number |
| Tax report | After one widening: the tax engine lists its rows and its tie |
| Margin by job | In money: yes, now. As a percentage: after one widening, a line that divides two others |
| Use of units (days out of days there) | After two widenings: bookings as a source, and the same dividing line |
| Budget against actual | After one widening: the budget as a source, and figures of two sources in one report |
| Stock value at a past day | After one widening: the item value engine must say what stock was worth at a day |
| Ledger detail with a running balance | As a list (SMART-LIST-1) on posted lines; the running balance is a column of the engine |
| All companies together (INTERCO-REPORT-1) | After one widening: `companies: 'several'` is in the contract; the run must take several, each asked its right, and lay one column across |
So no company needs a report in code of its own for these, once the widenings named here are built.
