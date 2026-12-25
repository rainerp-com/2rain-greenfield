# SHOP-RESULT-1 — The result of each shop, department or place in one company

Status: DESIGN (round 3; no code; one part waits for the owner, question 1)
CI tier: pending full
Branch `packet/SHOP-RESULT-1` from `packet/BATCH-270` b07ff7aaa. Read, not run, except the timings and the sharing of cents (H10).
The independent read (`claude/review-SHOP-RESULT-1`) said REVISE with thirteen holes; way 1 stands. Each is answered under "Round 2 and 3"; round 3 writes in the seven points (R1 to R7) of its second part, text only. "Shop" below is only an example: the company names its own kinds.
## Questions for the owner
Question 1 is open. Questions 2 to 5 are decided as recommended, by the orchestrator, not by the owner.
1. **STOP, needs a new right. May a role be given "Sees the result of: North" and nothing else of the books?** Today a person reads all the books of a company or none (`ledger_may_read`, 0157:34; a role is held for a company, never for one record). Recommended: yes, as a tick on a role, off until the company sets it. That person sees one column: no total, no "not marked", no other shop, no entries. A shop with one employee shows that wage. Slice 6 waits; the rest does not need it, and no tick and no text of it appears before the answer.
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
| Income and prepaid cost over time (0294:479; plan :355) | refused at issue with a job (0188:59); see JOB-MARK-1 | frozen on the schedule when the bill or invoice is issued |
| Its undo (0198:973) | copied | the original's |
| A credit that shortens the months (`ledger_recognition_reductions`) | none | the mark the credit took: 600.00 of credit on South takes the unearned 500.00 from South too |
| Bank fee, interest (0199:993) | none | the person's choice on that press |
| Its undo (0199:703) | **would be lost** | the original's |
| Wear of an asset, its sale (0191:419, :516) | none | the asset's own record on that day; undo copied (0191:480) |
| Posting rule (0210:339) | one member a leg | the record or line, now also beside a job |
| Between two companies (0185:156) | none | choice for each company; else not marked |
| Opening balances (0155:514) | none | none: only balance accounts. Income and cost of a year already begun: the journal line's choice |
| Undo of a supplier's credit (0251:177) | **undo would be refused** | the original's |
| Undo between two companies (0189:189) | **would be lost** | the original's |
| Issue under an older binding (0155:320) | no place for one | none: a mark needs the newer binding, as the job link does |
| Wages | no writer | see question 5 |
| Tax | none | tax accounts hold none; tax that cannot be claimed back stays in its line's cost, shared alike |

**Five traps found by reading.** None is live: no such line has a mark today. (a) A bank undo rebuilds its lines without marks: the shop would keep the 12.00 and "Not marked" would show -12.00. (b) The undo of a count rebuilds its claim without marks: every undo of a marked count would be refused (`ledger.originClaimRequired`). (c) The run over time sums one line per account, so a mark on the schedule would vanish. (d) The undo of a supplier's credit has fault (b). (e) The undo between two companies has fault (a): North keeps 500.00, "Not marked" shows -500.00. Rule: whoever rebuilds the lines of an earlier entry reads their sets, as 0182:68 does. One test walks every undo with a marked line.
## Two ways
**Way 1, recommended: use the marks that exist.** Each writer's plan hands the mark to the one writer; a shared cost becomes two lines of the entry.
- *Cost:* no new store for the mark; about 14 functions stated again from their last text, all Critical, spread over slices 1 to 3; one table for shares, one for changes, one column on the schedule.
- *For it:* what the person confirms holds the mark; voids and returns already carry it; the books cannot be changed behind it; one truth.
- *Risk:* a function restated wrongly moves money, so without a mark every entry must keep its digest byte for byte. At most three kinds in a release, so for all companies of one environment together (`schemas.ts:3660`).

**Way 2: a list beside the entry** (entry, line, kind, shop, amount), filled in one place after the writer.
- *Cost:* one table, one hook, smaller change to the kernel. *For it:* any share, any number of kinds, changes are rows.
- *Risk:* a second truth beside the marks of ME-3a, which X21 ruled out; what the person confirms does not show it; the entry no longer knows which bill line a sum came from, so the hook must work the bill out a second time, and a cent of difference is silent.

**Speed, measured** on an invented ledger in plain tables (PostgreSQL 16, one process, median of 8; 200,000 lines, 100,000 entries, 5,000 jobs, 4 shops, 21,092 sets). Both ways gave the same total as today's statement.

| Period with the one before it | Today | Way 1 | Way 2 |
|---|---|---|---|
| 2 months | 41 ms | 43 ms | 45 ms |
| 2 years | 135 ms | 234 ms | 246 ms |
| all 3 years | 237 ms | 418 ms | 266 ms |

A report may take 2,000 ms (`declared-report.ts:81`). These plain tables have no row rules, so the figures are an estimate; the speed on the real tables is a gate of slice 1b. Way 1 must sum by account and set first and name the shop last; joining first was slower (461 ms for 3 years). Not measured: the time of one posting; slice 1a measures a bill of 100 lines with two shops.
## How it behaves (way 1)
- **Statement.** One new read beside 0187, not a change of it (BUDGET-CHARTS-1 works on its page). One kind at a time; a column for each shop, "Not marked", and the whole, all from the same rows in one read. More than 12 shops: the 11 largest and "Others". Who may not read the list of shops gets the statement as today and a sentence.
- **Chosen, taken by itself or copied:** three rules, H6.
- **Shared line.** Amounts or parts on a bill's line; they must add up, or the bill is refused in words. Each part is a charge of its own and is spread by itself. Cents: H10.
- **Changed later.** Never an edit: one entry of today on the same account, out of South and into North (kind `reclass`, which the writer knows and nobody uses). The person sees both shops, the amount and the day, and says yes, with the right to post journals. The old month stays as it was. Undo is its mirror. Every undo of the first entry is refused until the change is taken back, named in words (H8). Goods that come back in part go to the shop now in force (H8).
- **Company B** compiles to the same bytes until it adds a kind. Closed in the real sign-in until opened.
## Round 2 and 3: the thirteen holes
- **H1, finished goods at double cost.** `stock_finish_lines` counts per set, not per slip: 60.00 from North's shelf and 40.00 from South's for one job put 60 + 40 = 100.00 into stock, not 200.00; the undo takes 100.00 out. Same slice as the first mark on stock, never later.
- **H2, the guard on unnamed parts.** It asks "no job in the set", not "no set": 30.00 taken for North without a job still refuses the finish. Together with H1.
- **H3, costs that move on after a change.** `stock_cost_sources` and `stock_finish_lines` read the mark now in force: the line with its changes. Freight of 100.00, South changed to North, then spread: North 0.00, South 0.00, goods 100.00. A line that has moved on has nothing left to change and says so. **R1:** the undo of a change is refused, in words, while a later cost, a finish or a part return stands on it; that one is undone first. Without this the undo would give North -100.00 and South +100.00. Tests in both orders: undo of the spread, then of the change: South 100.00, North 0.00; the change first: refused, nothing booked.
- **H4, undo paths without marks.** Traps (d) and (e) above. A supplier's credit of 500.00 on North, undone: North 0.00, not marked 0.00. A marked line reaches a writer only after its undo keeps marks.
- **H5, only income and expense lines take the mark.** A bill for North of 5,000.00 for a machine and 80.00 of oil is issued: North 80.00, the machine without a mark (its wear takes the asset's own). For 1,200.00 over 12 months the holding line has none and the schedule keeps North: 100.00 a month. A mark typed on a balance line itself is refused, in words.
- **H6, chosen, derived, copied.** *Chosen* by a person: refused as today if archived or not theirs to read. *Derived* from the record or the place: company and existence are checked, never the poster's right or an archive; the review says the name, or "a shop you may not see". Ann and Ben post the same bill of 300.00: North 300.00 both times. *Copied* from an earlier entry (part back, later cost, finish, months): not asked again. South archived in June: 400.00 and -160.00 both on South. "Not marked" only when the record names none. **R6, who says it is derived:** never a flag from the application. The database works it out, as JOB-MARK-1 does for a copy: derived means that the saved record or line names the shop, so a shop saved in a field of a bill is derived; chosen is only what is typed at the press itself (a bank fee, a part of a shared line) or in a journal. New sentence for the kernel note's row on marks (`posting-kernel-guarantees.md:29`): "A chosen mark must be readable and live; a derived one must exist in the company; a copied one is taken from the entry it follows and is not asked again."
- **H7, the lock (R4).** A derived or copied mark takes no lock: records are never removed (`module-storage-materializer.ts:2443`) and a stored set cannot change. Only a chosen mark takes `FOR KEY SHARE NOWAIT`. That goes together with an archive and a plain edit, but not with every edit: one that changes an address, or on which a rule runs, holds the record `FOR UPDATE` (`module-runtime-interpreter.ts:20669`), and a mark chosen in that moment has to be tried again. Test: an open edit of North's *address* and two bills of 50.00 that name North: North 100.00, no refusal.
- **H8, the change of a mark (`reclass`).** The writer itself changes: dated today; same account on both sides, equal amounts, income or expense only, the mark differs; undone by a second `reclass` that names the first. Lines of a price difference are left out, in words. Each change names the one before and only the last is undone: South to North to West with 100.00, the first undo is refused; after both undos South 100.00, North 0.00, West 0.00. Until then every undo of the first entry stops: void, asset, whole return, count, months, rule, and the automatic one, by one check in the writer where an entry names its original. **R3:** two undos name none and ask by themselves: the bank line (0199:703; a fee of 12.00, North changed to South, then undone would give North -12.00, South +12.00) and the step between companies (0185:156, called by 0189:189). The deposit has no line that takes a mark. One test for each. No change on an entry whose reversal waits. **R2:** a part return is not stopped: it reads the mark now in force, as H3 does. 400.00 changed from South to North, 4 of 10 back: North 240.00, South 0.00; R1 then guards the undo of the change. Needs the right to post journals and to read both shops: no new permission.
- **H9, the shelf's shop at the taking.** The mark is fixed on the movement when goods are taken: the record's shop, else the shelf's. Held in May on North's shelf, the shelf moved to South, released in June: North 100.00, South 0.00. Release, part back and later cost read it there; later cost groups by job and shop.
- **H10, cents never below zero.** A month's cents go to the shops furthest behind their share, never more than a shop's whole; the last month takes the rest. Shares 6:6:2 of 14 cents over 14 months: after ten 4, 4, 2; after eleven 5, 4, 2 (the old rule gave 5, 5, 1); at the end 6, 6, 2. Lines of zero are left out. 20,000 generated schedules: no month and no shop below zero, every month and every shop exact.
- **H11, a credit note takes the line it names.** Its refusal is lifted for these kinds only: 200.00 credited on a 1,000.00 line of North: North 800.00. The job stays as it is.
- **H12, posting rules (R7).** The step reads the rule from the active release (0210:339) and the entry keeps only a version number, so the old rule is not at hand. Where the versions differ, the comparison leaves out the kinds that no line of the posted entry bears. A record posted at 90.00 before the rule named a shop can still be edited; changed to 95.00 it is refused as today; its undo is 90.00 not marked.
- **H13, three kinds** are counted for each release. A kind taken off always goes on counting: the compiler cannot see whether a line bears it. Old marks stay readable (North's 1,000.00 of last year still shows).

**The report's own answers.** Until slices 2 and 3 are in, the bottom line of a column reads "Marked so far"; only the whole company's says "Result". Above the table: since which day marks exist, the total not marked, and what is not divided yet, each with its amount ("goods sold 650.00, months 120.00, bank 15.00"). Until slice 3 a credit of 600.00 on an invoice over months stands on South while its months give 500.00 back unmarked: the figure for months holds that 500.00 too. A closed shop keeps its column and name. Who sees only some shops by their own rows (READ-SCOPE-1) counts as not seeing the list: no columns. One hidden shop goes to "Shops you may not see" with its amount, so the row adds up. A click opens that column's entries only.
## Slices
1. **1a, the marks:** the Customize form "Result by…" (the kind, and which links of a record or line give it); journals, invoices, bills, credit notes; H5 to H7, H11, H13; of H4 the test that walks void and credit. If it grows too large, journals are cut off first (`ledger_manual_plan` alone).
2. **1b, the report,** after 1a, with the words above. Gate: 200,000 lines, two years, real tables and row rules, under 1,000 ms.
3. **2, stock:** sold, used, back, counted, scrapped, later costs, price difference, finished goods; "a place gives the mark"; H1, H2, H9, traps (b), (d).
4. **3, the rest:** over time, assets, bank, posting rules, between companies; H12, traps (a), (c), (e).
5. **4, one line shared** between shops; H10, which matters only here.
6. **5, a mark changed later,** and its undo: H3, H8. The writer changes, so a full review.
7. **6, one shop only:** after question 1.

Slice 1 starts only after the tax lanes T4A, T5 and T7A **and JOB-MARK-1** have joined (R5), and on the joined text of BOOKS-MONTH-1 (`ledger_entry_planned`) and MOVE-IN-1 (`stock_book_difference`). JOB-MARK-1 brings the ground of H5 and H6: `ledger_recognition_schedule.cost_object` and the proof of a copy, `ledger_mark_copied`. Both are widened to all marks; no second column or proof stands beside them. The word "Result" on a column, and any opening in the real sign-in, only after slices 2 and 3; until then the builder's trial may show it. A trap whose writer first gets marks in a later slice is repaired there, before the mark.
Digests: without a mark the key is left out, never null, and the order of lines stays; one digest of each writer is pinned before and after.
## Tests, with amounts
| January | North | South | Not marked | Whole |
|---|---|---|---|---|
| Invoices | 1,000.00 | 600.00 | 50.00 | 1,650.00 |
| Cost of goods | 400.00 | 250.00 | 0.00 | 650.00 |
| Rent, one bill of 300.00 | 200.00 | 100.00 | 0.00 | 300.00 |
| Bank fee | 0.00 | 0.00 | 12.00 | 12.00 |
| **Result** | **400.00** | **250.00** | **38.00** | **688.00** |

- The whole equals 0187 to the cent, after every writer above, and again after each undo; a generated run of mixed postings, shares, changes and undos checks it. Red when a line without a mark is dropped.
- Rent with 21.00 of tax that cannot be claimed back: 214.00 and 107.00, payable 321.00. A share of 200.00 and 90.00 is refused. 100.00 in three equal parts: 33.34, 33.33, 33.33. The amounts of H1 to H13 are tests too.
- 300.00 paid ahead for 12 months, shared two to one: 25.00 a month as 16.67 and 8.33, then 16.66 and 8.34, then 16.67 and 8.33; after a year 200.00 and 100.00.
- January closed; on 10 February South's 100.00 of rent goes to North: January unchanged; February's costs North +100.00, South -100.00, whole 0.00. Pressed twice: once. Two people at once: once. Undo: 0.00 each.
- A bank fee of 12.00 marked North and undone: North 0.00, not marked 0.00. A marked count of -30.00 undone: posted, 0.00.
- North's job uses a part of 40.00 from South's shelf: North 40.00 (question 2). 10 sold for 400.00 of cost, 4 come back: North 240.00.
- After a change of mark finished goods and later costs keep their sums, for the whole and for each shop (H3).
- A shop of company B on an entry of company A is refused like an unknown one. An app without a kind: release bytes and entry digests equal before and after.
- Fits a repair business with two shops and a hire company with depots; also departments in an office.
## Stays out
A balance sheet for each shop; sharing head-office cost by a key; budgets by shop; marking what was posted before the start in one press; more than three kinds.
