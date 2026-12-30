Verdict: REVISE
d99fa8ff083a7367090bea2a59473ad67ae7d4bb

Read from d4e5c8dee9, slice 2 whole, with git only. Nothing was run: what is said of a test is what its text asserts. "pg/" is `packages/postgres-provider/src/`, "0408" is `db/migrations/0408_companies_together_goods.sql`.
In short: the three musts of slice 1 are cured. The main road of slice 2 is right to the cent: on the shelf, partly sold on, sold back, a third own company, over a month's or a year's end. Four things are not: who may read single papers, credits that are said nowhere, goods sent back, and what stays in the stock after the time in which it was said.

## Musts

**M1. The new function shows invoices to a person who is kept to a part of them.**
0408 asks `intercompany_pair_may` (lines 30 and 163). That asks only the plain right to the type in each company. It does not ask whether the person sees only their own records of it, or whether the number or the total is a hidden field. Everywhere else this is asked in the program: `readsWhole` (`pg/own-company-bills.ts:301`: "who is kept to a part is shown none of it") and the open accounts (`authorizeOpenItemLedger`). For the goods nothing asks it: `companies-together.ts:831` passes the answer on.
- Case: a bookkeeper may read the statements of North and South, but in North only the invoices of their own customers. The page says "What South owes North by invoice could not be read whole, so nothing of it is taken out", and below it "North billed South 1,000.00 with INV-7, and no bill that stands was made from it there". Number and amount of an invoice that person may not open. Its income is taken out as well, so the page also contradicts itself.
- The same for credits: 0408, lines 69 to 78, gives the amounts of credit notes with no right to credit notes asked, and "Of INV-7, North credited South 400.00" is said. 0385's own answer keeps back what credits took off from whoever may not see them.
- Cure: in the read, ask for each pair what `readsInvoice` and `readsBill` ask, before the goods are read. A pair that fails is left out of papers, credits and invoices without a bill, and has only the sentence "could not be read whole". Without the right to credits: say that credits could not be read, no amount. Look the same way at a hidden cost of an item; `stock_cost_right` asks rights, not hidden fields.
- Test: three people: own invoices only, the total hidden, no right to credits. No INV- number, no amount, Sales as in the books. Control: take the question out.

**M2. A credit that is not tied to goods makes sales and costs wrong, and nothing says so.**
`pg/goods-between.ts:547-566`: a paper that is a cost at the buyer goes out whole; its credits are looked at only for goods that are tied (line 569). A credit is a paper of its own and stays in.
- Case A, work: sales to outsiders 5,000.00. North bills South 1,000.00 for work, then credits all of it; South books both. Right: sales 5,000.00. Shown: 5,000.00 + 1,000.00 - 1,000.00 - 1,000.00 = 4,000.00, and costs 1,000.00 too low. The result is right, no sentence, no row.
- Case B, all goods sent back, the ordinary way: the last goods may not go back while an added cost stands on them (`stockCost.returnLeavesCost`), so South first undoes "Add cost to stock". Then nothing of the bill is in stock, `judge` answers "a cost like any other" (line 237), 1,000.00 goes out of sales and of costs, and the credit of 1,000.00 stays: sales of the companies are -1,000.00.
- Cure: read the credits of the whole invoice, not only of its goods lines. Name each paper that goes out and has a credit in this time or later: "North credited South 1,000.00 on INV-7; the sale is out, the credit is not." Better: take the credit out as well where South's side is known.
- Test: both cases; sales 5,000.00, or the sentence with the amount.

**M3. Sent back on both sides: result and stock are too high, and the page says it is out.**
`pg/goods-between.ts:442-448` lets the goods leave with a share of the gain. In the books they leave with none: goods tied by "Add cost to stock" arrived at 0.00, a return takes the cents of its own arrival (0.00), and all of the added cost stays on what is left (0261, 0405).
- Case: 10 bought for 600.00, sold to South for 1,000.00, 4 sent back, credited 400.00 and booked so by South.

| | North | South | taken out | shown | right |
|---|---|---|---|---|---|
| Sales | 600.00 | | -600.00 | 0.00 | 0.00 |
| Costs | 360.00 | -400.00 | -360.00 | -400.00 | 0.00 |
| Result | 240.00 | 400.00 | -240.00 | **400.00** | 0.00 |
| Stock | 240.00 | 1,000.00 | -240.00 | **1,000.00** | 600.00 |

- The balance sheet still ends at 0.00, so nothing draws attention. The sentence says "that is out as well" and that the credit "stays as it is booked there", not that result and stock are 400.00 too high. The unit test asserts the 240.00 of gain and leaves out result and stock (`test/unit/goods-between.test.ts`, "on both sides: out as well"); its own note says the goods leave at nothing.
- Cure: what stands in South's stock above what the goods cost North is 1,000.00 - 360.00 = 640.00. Take that out, and say or take out South's 400.00. Can that not be known, leave the paper in, name it, and give the 400.00.
- Test: this table, result and stock too, through the app's own actions: the record says that a return was proved on the arithmetic only.

**M4. A gain that stays in the stock is said only in the time of the sale; afterwards the balance sheet is too high without a word.**
`leave` names a paper only when it has income or cost inside the time (line 515), and `lost` counts only within it (lines 355, 469). A balance sheet stands at its last day and holds all that came before.
- Case: December: goods bought for 600.00, sold to South for 1,000.00 on an invoice typed by hand; South adds the cost to stock. December says "not tied to both papers". On 31 January, opened as usual from the first day of the book year: stock 1,000.00 where 600.00 is right, equity 400.00 too high, not one sentence, no row in "What does not match". The same for goods made into something else in December ("could not be taken out: 400.00") and for a cost that may not be read.
- Cure: for the balance sheet say it up to the last day: the sum of the gain that could not be taken out, and the number (first ones by name) of earlier papers whose goods went into stock and are not taken out. The income statement may stay as it is.
- Test: sale in one year, balance sheet in the next: the sentence and the row are there.

## Shoulds

1. **Two months of one return.** Credited in November, goods back in December: "the two do not say the same" is untrue, they say it in two months. In between, with all goods gone, 400.00 of gain falls into "could not be taken out" (line 468).
2. **A past month changes afterwards.** 0408 reads what an invoice billed, and its credits, as they stand today (`released_at IS NULL`). An invoice of October voided in November: October, opened again, says "goods are not tied" and shows the sale. Go by the days, as the entries do.
3. **Both papers voided in a later month:** October 0.00; November income -1,000.00 stays, named as "halves" with -1,000.00 and 0.00. Named, so no must; take it out, both halves are of that month.
4. **Two items on one bill** go out only when each item's part of the added cost equals its lines to the cent. Rope 1,000.00 and paint 200.00, split by quantity as 600.00 and 600.00: the whole paper is "not tied". Say in Customize or in the sentence that the parts have to be typed.
5. When South follows the advice of the product (undo the cost, send 4 back, add 600.00), billed 1,000.00 is not the 600.00 in stock and the paper is "untied". Compare with what is left after the credit.
6. Several bills' worth of work in the program: `judge` goes through all added costs for each paper, `moves.filter` runs through all movements for each return, and a circle starts everything again. The database allows 20,000 papers and 20,000 movements for each company; the time limit does not reach this part, and the server answers nobody meanwhile. Index by company and item. Measured are 2,000 papers.
7. "Too much" is told by the code of a stopped statement (57014). It covers any stop; fine, but then the whole 2 seconds come on top of the statement's own. Say the longest time in the record.
8. The merged customer (should 3 of the first read) has no test. "Both amounts are said" has a test and no control.
9. The 22 older controls whose file was changed to 0409 were not run again. They ride the nightly slice; say who looks.

## For the joiner

- **0408 and 0409 are taken** on main (to 0415) and on `packet/BATCH-291` (to 0419). New numbers after those.
- **0409 is 0407's text and one line.** Main closes more parts since (last in 0415). Renumbered and put on top as it is, it **opens them again without a conflict in the file**. Take the newest text and add `eachCustomer`; then name the new file in the 22 controls. `closed-parts-kept.test.ts` conflicts: keep every row of both.
- Suites 859 to 862, and 806 and 807 in ci.yml: 859 to 861 are used on BATCH-291. A second key of one name in package.json wins silently.
- With BATCH-291 (e857f684b2) also `source-report-words.ts`, `source-report-run.ts`, `engine-source-reads.ts` and `reader-rungs.ts` conflict. Not in conflict and still open: `source-beside-run.ts` asks one company only and never `seenInEach`; `limited` must be united over the companies; `askIn` for every maker of a run; `DOCGEN_LINE_CUSTOMER_SURFACE_READER` above the highest number; `taken.stocked` inside `pressed.one`.
- **CURRENCY-1** (291b93d4fe): no conflict in a code file. 0408 adds `ledger_lines.amount` of any currency as whole cents and never looks at the entry's currency; safe only while 0380 refuses first. It needs the home amount there, in `sold`, `bought`, `kept` and the credits; `unbilled` turns an amount it cannot read into 0.00 (`companies-together.ts:719`). `currencyDifference()` still takes no arguments.
- A new kind of stock movement or of added cost (first stock, finish cost) has to be looked at in `goods-between.ts`: what it does not know goes to "could not be taken out".

## Answers

**1. Slice 1.** M1 cured: one row for each invoice with the bill that stands, and a row for the whole difference where the papers do not add up to it; test "voided there and made again", unit test, control. M2 cured: both amounts, each month, tested on the last and this month. M3 cured, tested with 350.00 and 0.00, control. Shoulds 1, 2, 4 to 10, 12 to 14 done; 3 done without a test; 11 said in the record; 15 in part, and the record names what is missing.

**2. Slice 2 against the design read, must 5.** (a) travels: right. (b) returns: M3. (c) made into something else: right in its own time, M4 later. (d) earlier times: right. (e) not arrived or not billed: named, no halves. (f) a company that may not be read: not told. Ruling 1, both papers asked: M1. Rulings 5 to 9 kept. The five corrections: own day (yes), own arrival (M3), a part sold before (yes), two periods (yes, in equity), neither cost nor stock (yes).
By hand, right as shown:
- On the shelf: sales 1,000.00 - 1,000.00, cost 600.00 - 600.00, stock 1,000.00 - 400.00 = 600.00, equity line 400.00, ends at 0.00.
- Half sold on for 650.00: cost 500.00 - 200.00 = 300.00, stock 500.00 - 200.00 = 300.00, result 350.00.
- Several costs: North pays 600.00 and 50.00 freight before the sale, South adds 30.00 of its own: gain 350.00, stock 1,030.00 - 350.00 = 680.00 = 600.00 + 50.00 + 30.00.
- Four sold before the cost was added: 160.00 of 400.00 is out of cost, 240.00 out of stock of 600.00: 360.00.
- Bill voided and made again, cost added again: gain +400.00 - 400.00 + 400.00, one bill, no difference.
- Two currencies: refused by 0380 before the goods are asked, with each company and its currencies.

**3. The function.** The statements in every company named, or no answer at all; the cost right in each company, and without it only its name in `hidden`; both papers for each pair, as far as M1. A company of another tenant, one alone, or another tenant's person: no answer; tested. Nobody learns of a company they may not read, by figure, count or sentence. No table is written. 0409 only closes: beside 0407's text one line more.

**4. The sum.** Companies less what is taken out equals what is shown, line by line, for a month, a year and over a year's end; the balance sheet ends at 0.00 in every case worked, the wrong ones too (M3). Sold in December, sold on in January for 1,300.00: December 0.00 and stock 600.00; January cost 600.00, result 700.00. An invoice and its bill in two months: each month keeps its half and says so; the two months together are right only when read as one time.

**5. RULE ZERO** holds: sources, sentences and one engine; no page, list or button by hand, no type named.

**6. Speed.** 2,000 pairs with 15,000 movements: 1.7 s more (the record, not verified). See shoulds 6 and 7.

**7. The record** is honest about what was not run. Not true as it stands: section 6, point 5 ("out as well", "with the gain of their own arrival": M3); section 4 ("said with every read": M4); the table for the owner ("a person who lacks one of these rights gets nothing": M1); credits for work are not among what is left out (M2).
