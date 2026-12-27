# BOOKS-REPORT-1 — Reports on the books and on stock, from the one report block

Status: BUILDING
CI tier: pending full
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
These three are data that fills in the form (`ready-source-reports.ts`); a company saves, renames, changes, copies and takes off its own.

## The review (12feb8a0b) and what cured it
1 contract merged, own shapes gone. 2 sums in the database; 12,000 lines tested. 3 stock at the end of a day. 4 the application's own right to the income statement beside the engine's. 5 a right for each column: a figure is "not shown to you", a name hides and its amount stays. 6 a company's own records are a source; clicked proof, and a made-up engine through the whole path. 7 sources are read once per design; counted for 1 and 40 reports. Filed points: above.
Found on the way: a report on own records rested on lists asked in part, so a person kept to their own records could have read everybody's sums. Every list a source rests on is now asked whole (`br1-own-records-as-all`).

## Gates
GATES_HERE

## Limits
500 lines in a report, 2,000 rows on a page; a very long period can meet the reader's deadline and is refused in words. Movements of stock tell no cost: only what is there now has a value. A customer or supplier is told for types with open items. Lots and needs are worked out before the snapshot. At the join with SMART-LIST-1's list: `engine-rests.ts` conflicts in one function (keep our branch for shared lists), and `test/helpers/staff-kind-fields.json` is worked out again.

## Test it yourself
1. Customize, Reports, choose a list, then "Cash flow statement". Save, approve. With 1,000.00 at the start, 300.00 in, 175.00 and 100.00 out, and 400.00 between two own accounts it shows 25.00 and 1,025.00. A rent of 100.00 paid with 80.00 and a loan of 20.00 stands under "Not sorted", -80.00.
2. "Movements of stock": 12 filters in at 58.80, then 5 out. The end is 7; "Stock there now" says 34.30.
3. "Lots that run out soon": a lot that ends in 10 days is there for 14 days and not for 7.
4. Make a record type of your own, and a report on it with two named lines and the month before beside it.

## Reports that accountants and shops ask for
| Report | By the block? |
|---|---|
| Income statement; two years side by side; stock value now | Yes, now. Our own income statement page stays until its owner's slice moves it (named lines, turned, compared) |
| Balance sheet, trial balance | Yes, now: balances at a day, with "of the fiscal year of that day" for earnings. Deleting ours is the next slice |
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

## Questions
None that stops the work.
