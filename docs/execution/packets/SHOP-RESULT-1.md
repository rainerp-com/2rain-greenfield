# SHOP-RESULT-1 — The result of each shop, department or place in one company

Status: DESIGN (no code; one part waits for the owner, question 1)
CI tier: pending full
Branch `packet/SHOP-RESULT-1` from `packet/BATCH-270` b07ff7aaa. Read, not run, except the timings. "Shop" below is only an example: the company names its own kinds.

## Questions for the owner
1. **STOP, needs a new right. May a role be given "Sees the result of: North" and nothing else of the books?** Today a person reads all the books of a company or none (`ledger_may_read`, 0157:34; a role is held for a company, never for one record). Recommended: yes, as a tick on a role, off until the company sets it. That person sees one column: no total, no "not marked", no other shop, no entries. A shop with one employee shows that wage. Slice 6 waits; the rest does not need it.
2. **A sale of shop North takes goods from the shelf of shop South. Whose cost is it?** Recommended: North, so that a sale and its cost stand in one column. The shelf decides only when the record names no shop.
3. **A shelf belongs to all your companies, so a shop named on a shelf must be on a list all your companies see. Is that all right?** Recommended: yes. If not, only records and people can name the shop.
4. **May anything be booked without a shop?** Recommended: yes. It stands under "Not marked" and stops nobody's work. A company that wants it strict makes the field required, which exists.
5. **The program books no wages** (clocked hours show a cost on a job, not in the books). Is it enough that the person who books wages gives each line its shop?

## What exists
- **The mark itself (ME-3a).** `ledger_lines.dimension_set_id` points to an unchangeable set of up to four members: the job a cost belongs to, and up to three kinds a release declares (`ledgerDimensions`, `ledger-dimension.ts:25`; 0145:17-83). Only income and cost lines can hold one (trigger 0102:30). Index on it: 0102:28.
- **The one writer** (`ledger_write_entry`, 0272:122) takes, checks and stores marks, and puts them in the entry's digest. With an original entry it copies the original's marks.
- **A journal by hand** can bind kinds per line or header (`documentPosting/v3`, plan 0154:306). **A posting rule** can give a leg one member (0210:339).
- **Income statement:** `ledger_statement_page` 0187:24, laid out in `ledger-statement-read.ts:94`; it can filter by one job.
- **Links:** an owner can add a link to an own type, an order or a place (`link.ts:60`, `:88`; from a place only to a list shared by all companies).
- **Missing:** no form declares a kind (left to "ME-4", never built; `ledger-cost-object.ts:37` accepts only the job); no writer but the first two sets one; no columns; no share; no change afterwards. No unmerged branch has any of it.

## Where each writer's mark would come from
Order everywhere: the person's choice on the line, the line's own record, the document's record, the place, else "not marked". The Customize form says for each record type which link gives the mark.

| Writer (last text) | Mark today | Mark from |
|---|---|---|
| Journal by hand (0154:453) | line or header, by v3 only | choice on the line, else on the journal |
| Its reversal, planned or by hand (0154:559, 0278:169) | copied | the original's |
| Invoice, bill (0297:363; plan 0188:47) | the job only | line, else document |
| Credit note (same) | the job only | the line of the invoice it names, else its own |
| Void (0182:14, 0155:468) | copied | the original's |
| Payment, deposit and its void (0211:118, 0204:474) | none | none: no income or cost line |
| Goods in, sent back (0261:858, :983), moved | none | none: no income or cost line |
| Goods sold or used (0202:23) | the job, on a slip | the record, else the place (`location_id` of the movement) |
| Goods back: whole, part, held (0231:111, :441) | copied | the original's |
| Count, scrap, damage (0299:969) | none | the document, else the place |
| Cost that arrives later (0261:302) | the job; the source line's set | each part as the goods it follows; the source line's |
| Finished goods (0288:216) | copied, per set | the lines the cost stood on |
| Price difference on a supplier's credit (0251) | none | the place the goods came to |
| Income and prepaid cost over time (0294:479; plan :355) | **lost** | frozen on the schedule when the bill or invoice is issued |
| Bank fee, interest (0199:993) | none | the person's choice on that press |
| Its undo (0199:703) | **would be lost** | the original's |
| Wear of an asset, its sale (0191:419, :516) | none | the asset's own record on that day; undo copied (0191:480) |
| Posting rule (0210:339) | one member a leg | the record or line, now also beside a job |
| Between two companies (0185:156) | none | choice for each company; else not marked |
| Opening balances (0155:514) | none | none: only balance accounts. Income and cost of a year already begun: the journal line's choice |
| Wages | no writer | see question 5 |
| Tax | none | tax accounts hold none; tax that cannot be claimed back stays in its line's cost, shared alike |

**Three traps found by reading.** (a) A bank undo rebuilds its lines without marks: the shop would keep the 12.00 and "Not marked" would show -12.00. (b) The undo of a count rebuilds its claim without marks: every undo of a marked count would be refused (`ledger.originClaimRequired`). (c) The run over time sums one line per account, so marks vanish. Each is put right in the slice that brings marks there.

## Two ways
**Way 1, recommended: use the marks that exist.** Each writer's plan hands the mark to the one writer; a shared cost becomes two lines of the entry.
- *Cost:* no new store for the mark; about 14 functions stated again from their last text, all Critical, spread over slices 1 to 3; one table for shares, one for changes, one column on the schedule.
- *For it:* what the person confirms holds the mark; voids and returns already carry it; the books cannot be changed behind it; one truth.
- *Risk:* a function restated wrongly moves money, so without a mark every entry must keep its digest byte for byte. At most three kinds a company. The writer holds each marked shop still while it posts (`FOR SHARE NOWAIT`): editing a shop's name at that moment refuses a posting, which must be tried again. It also asks that the poster may read the shop.

**Way 2: a list beside the entry** (entry, line, kind, shop, amount), filled in one place after the writer.
- *Cost:* one table, one hook, smaller change to the kernel. *For it:* any share, any number of kinds, changes are rows.
- *Risk:* a second truth beside the marks of ME-3a, which X21 ruled out; what the person confirms does not show it; the entry no longer knows which bill line a sum came from, so the hook must work the bill out a second time, and a cent of difference is silent.

**Speed, measured** on an invented ledger in plain tables (PostgreSQL 16, one process, median of 8; 200,000 lines, 100,000 entries, 5,000 jobs, 4 shops, 21,092 sets). Both ways gave the same total as today's statement.

| Period with the one before it | Today | Way 1 | Way 2 |
|---|---|---|---|
| 2 months | 41 ms | 43 ms | 45 ms |
| 2 years | 135 ms | 234 ms | 246 ms |
| all 3 years | 237 ms | 418 ms | 266 ms |

A report may take 2,000 ms (`declared-report.ts:81`). Way 1 must sum by account and set first and name the shop last; joining first was slower (461 ms for 3 years). Not measured: row rules of the real tables, and the time of one posting (one more record read and lock a shop).

## How it behaves (way 1)
- **Statement.** One new read beside 0187, not a change of it (BUDGET-CHARTS-1 works on its page). One kind at a time; a column for each shop, "Not marked", and the whole, all from the same rows in one read. More than 12 shops: the 11 largest and "Others". Who may not read the list of shops gets the statement as today and a sentence.
- **Taken by itself or chosen.** A mark a person chose and that is archived or unreadable refuses, as today. One taken by itself that cannot be used does not stop the work: the line is "Not marked", the review says so, and a list shows such lines. This is new for the kernel (X21: a withheld link refuses): the design read should judge it.
- **Shared line.** Amounts or parts on a bill's line; they must add up, or the bill is refused in words. Cents: each shop gets what is due so far less what it has, so the last month takes the rest.
- **Changed later.** Never an edit: one entry of today on the same account, out of South and into North (kind `reclass`, which the writer knows and nobody uses). The person sees both shops, the amount and the day, and says yes, with the right to post journals. The old month stays as it was. Undo is its mirror. A void of the first entry is refused until the change is taken back, named in words. Goods that come back in part keep the first shop; the change's page names the difference and offers the next change.
- **Company B** compiles to the same bytes until it adds a kind. Closed in the real sign-in until opened.

## Slices
1. Customize form "Result by…": the kind, and which links give it. Journal lines, invoices, bills, credit notes. The statement with columns.
2. Stock: sold, used, back, counted, scrapped, later costs, price difference; trap (b).
3. Over time, assets, bank, posting rules, between companies; traps (a) and (c).
4. One line shared between shops.
5. A mark changed later, and its undo.
6. One shop only: after question 1.

After slice 1 the columns are already true: what later slices bring stands under "Not marked".

## Tests, with amounts
| January | North | South | Not marked | Whole |
|---|---|---|---|---|
| Invoices | 1,000.00 | 600.00 | 50.00 | 1,650.00 |
| Cost of goods | 400.00 | 250.00 | 0.00 | 650.00 |
| Rent, one bill of 300.00 | 200.00 | 100.00 | 0.00 | 300.00 |
| Bank fee | 0.00 | 0.00 | 12.00 | 12.00 |
| **Result** | **400.00** | **250.00** | **38.00** | **688.00** |

- The whole equals 0187 to the cent, after every writer above, and again after each undo; a generated run of mixed postings, shares, changes and undos checks it. Red when a line without a mark is dropped.
- Rent with 21.00 of tax that cannot be claimed back: 214.00 and 107.00, payable 321.00. A share of 200.00 and 90.00 is refused. 100.00 in three equal parts: 33.34, 33.33, 33.33.
- 300.00 paid ahead for 12 months, shared two to one: 25.00 a month as 16.67 and 8.33, then 16.66 and 8.34, then 16.67 and 8.33; after a year 200.00 and 100.00.
- January closed; on 10 February South's 100.00 of rent goes to North: January unchanged; February's costs North +100.00, South -100.00, whole 0.00. Pressed twice: once. Two people at once: once. Undo: 0.00 each.
- A bank fee of 12.00 marked North and undone: North 0.00, not marked 0.00. A marked count of -30.00 undone: posted, 0.00.
- North's job uses a part of 40.00 from South's shelf: North 40.00 (question 2). 10 sold for 400.00 of cost, 4 come back: North 240.00.
- After a change of mark: finished goods, later costs and a job's own result keep their sums (they read the same sets: `stock_finish_lines` 0288:91, `stock_cost_sources` 0261:258).
- A shop of company B on an entry of company A is refused like an unknown one. An app without a kind: release bytes and entry digests equal before and after.
- 200,000 lines on the real tables, two years: under 1,000 ms.
- Fits a repair business with two shops and a hire company with depots; also departments in an office.

## Stays out
A balance sheet for each shop; sharing head-office cost by a key; budgets by shop; marking what was posted before the start in one press; more than three kinds.
