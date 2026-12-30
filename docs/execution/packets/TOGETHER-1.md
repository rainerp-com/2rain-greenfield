# TOGETHER-1: several companies as one

Status: BUILT (slices 1 and 2, with every read of both cured; gates green in the lane; the full run rides the orchestrator's batch)
CI tier: pull request
Branch `packet/TOGETHER-1` from b4d5630f7b. Critical: money and company separation. Slice 1 is the brief's 1 to 4, slice 2 its 5. Invented names and amounts only.

## For the owner's list: rights, functions, tables
**Slice 1: nothing new.** It asks what is there: `platform.ledger_companies_together` (0380), `intercompany_bill_between` and `_pairs` (0385), `ledger_source_lines` (0387).
**Slice 2: one function that only reads,** provisional 0408 (the join renumbers). No table, role, permission or posting rule; everything stays closed. A second migration, 0409, only **closes**: a billing button with a customer on each line is told by a name of its own (`eachCustomer`) and waits for a ruling in the real sign-in, in the program (`staff-review-kinds.ts`) and in the database.
| Function | Login | What it asks inside | In one sentence |
|---|---|---|---|
| `platform.ledger_together_goods` | `north_star_runtime`, as 0380 | the statements of EVERY company named (0380's gate); then, only for pairs the program found to be read whole, both papers (`intercompany_pair_may`) and every type that credits one of them; then in each company the right to what goods cost (`stock_cost_right`) | It gives the program the papers two own companies made for each other, what was credited of them and how the goods in them moved, so that what one earned from the other is not counted; a person who lacks one of these rights gets nothing of it |
Since the read it takes two answers more, `asked` and `costed`; both only narrow. **Before it is called the program asks** (`readBetween`, `own-company-bills.ts`), for each two companies, what a bill between them asks: every invoice, bill and credit, none of a person's own only, no hidden field; and whether a cost of goods is hidden. Without it: one sentence, no number, no amount.

**Since the read of 4b0a5584d2, no new function, table or right.** The same function reads one thing more: credits that name no paper and are not all used on the papers of its answer, by the customer or supplier record that is the other company (0385). It gives them only for a pair of which every paper, every credit **and all that says what a credit was used on** may be read whole, asked in the program and again in the database. Since the read of de77977b08 it reads less: what else a credit was used on is not looked up any more, and the right to it is still asked.

## Where this stands
The reads are `reviews/TOGETHER-1-design.md`, `-code-1.md`, `-code-2.md`, `-code-2r2.md` and `-code-3.md` (branches `claude/review-TOGETHER-1-...`). Slice 1 is accepted; of slice 2 the last read (de77977b08) left one small must, cured here.
- **M2c.** Of a credit only what is used on the papers of this answer counts as used. Paid back, or used on a bill that is not linked, it is on no bill the two companies share, and is said with its amount as before: "South has 400.00 of credits from North ... used on no bill the two companies share: they are not taken out, and costs are too low by them". The walk over every type of use is gone from 0408. Through the app, `together-credits-used`: outside sales 5,000.00, a paid bill, 400.00 credited on both sides, then paid back by the block that is there for it: shown 4,600.00 and -400.00, and with what is said 5,000.00 and 0.00, before and after. Used on a bill typed by hand: the same, beside that bill's own 300.00 of cost, which nothing links. The control counts every use again and turns nine tests red.
- **Should 1:** "stock and equity **may be** too high by it", and in the limits. **2, 4, 5:** in the limits.
- **Should 3:** 0408 asks a right once for each company and type. Measured with seven invented companies that all stand for each other (42 pairs, each direction one), two kinds of papers for each pair, nothing billed, another test running beside it, the old and the new text in turn, twice: 10 pairs 1.4 to 2.0 s before and 0.5 s now, 20 pairs 2.9 to 3.1 s and 0.6 s, 42 pairs **7.4 s and 0.8 to 1.1 s**. So the 2 seconds were gone at some 14 pairs of two kinds; now seven companies fit, and their whole report was read in 1.6 s. That nobody gets more by it is held by the two controls for the rights, red on the new text.
- **Should 6:** a kind of papers whose design is gone is left out alone and said by its name; the pair stays read. Whoever may not read that type is told "a kind", without the name.
- **Should 7:** a naming that ended, a credit used in part with the rest waiting, and a seller's credit that names no invoice (waiting, partly paid out, and used on the invoice) are tests through the app.

**Of the read before (4b0a5584d2), still true:**
- **M2b, by cure (a).** A credit on one side of a paper does not say 0.00 for the other: the sentence says what is too low and nothing of what is not known, and the row leaves that cell and the difference empty. Without the right to the credits of either, or to their uses: no word of it.
- **M4b.** Goods that went on to an own company on a sale that is tied count as still in stock. All sold back, and sold on to a third company, both asked for January: INV-1 is said with 1,000.00.
- **Shoulds. 4** a pair of which one kind of paper may not be read is unread whole, so the sentence is true. **6** no sentence and no row for goods sent back at 0.00. **8** five pairs by name, then "... more". **10** controls for the hidden cost of a piece and for goods in the stock of both.
- **9, measured here** (4 processors, invented papers copied in the database, statistics fresh):
| What | Before | After |
|---|---|---|
| the rights the program asks (`readBetween`), 2, 10 and 50 companies | 0.06, 0.3, 1.6 s | 0.08, 0.4, 1.7 s: not changed, a little more is asked; it lies before the time limit |
| 0408, 1,000 pairs of papers, 2,000 credits on them | 13 s | 0.5 s, with 1,000 unused credits more; the same answer to the letter |
| 0408, 2,000 pairs, 4,000 credits | 28 s | 0.9 s, with 2,000 unused more (both with the database's own timing on) |
| 0408, 8,000 pairs, 19,500 credits | not run: far above | 6 to 7 s |
  **So before this the 2-second limit was reached at a few hundred linked papers, and nothing was taken out ("too much between these companies"):** the type of a bill was worked out of the whole release for each invoice, and papers and credits were searched one by one. Three statements of 0408 are said another way; no figure changes. By these figures some 3,000 to 4,000 pairs fit now; the edge itself was not measured. The 1.7 s for 2,000 pairs in the earlier record does not hold for papers like these.
- **Green on PostgreSQL, on the last code:** `together-credits-used` 12 (new), `together-credits` 18, `-goods` 11, `-papers` 7, `-reports` 10, `companies-together` 11 and `-rights` 9, `own-company-bills` 21, `-again` 18, `-match` 8 and `-published` 1, `source-rights-everywhere` 2; `check:schema` passes. `together-split` was not run again: nothing it touches changed.
- **Unit and architecture:** the nine unit files that name a changed module, none red; `general-blocks`, `record-names`, `test-reachability`, `expected-red-live-target` and `ci-tiers` green. In `repository-hygiene` one and in `dependency-boundaries` three are red: they plant or look for a real Docker container, which this machine does not have; the read before had the same kind. The types, both halves; lint and format of what was touched.
- **Controls, red and restored on the last code:** all 21 of `t2-`, one of them new (`t2-credit-used-elsewhere-said`: every use of a credit counted again). The controls for the two rights and for the kept-to-a-part name the new text. The `t1-` were not run again: what they change was not touched.
- **Not run:** the whole unit suite, a browser, the full run, the 22 older controls that name 0409.
- **Still without a test:** the set-up through the assistant, a comparison period, an earlier year in the source, a share in a split, a void that frees its lines, a merged customer; a credit used on two bills, a third own company, moved on at cost and made into something else are proved on the arithmetic, not through the app.
- **For the joiner:** the list of `-code-3.md` holds. `together-credits-used` stands in suite 862 with two others and moves with it; its estimate reshuffled the shard lists in `ci.yml`, which the scripts generate. New: 0408 sums `ledger_lines.amount` in one more way (the credits are one join now), so CURRENCY-1's `home_amount` belongs there; `used` of an unused credit is in the credit's own currency too.

**A company adds this by** making a list of its own (account number, shared line) and a report in Customize that reads "Several companies as one" and names that list; **sees then** one income statement and one balance sheet of its companies, what was taken out and what could not be; **and without it** no screen, list or question says anything of it.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** The report block over a source of `engine-sources.ts`, an own record type for the shared lines, and the button that makes a bill of a record's lines. Yes, all in Customize, on record types no code names. No page, no new block, no new kind of change.

## 1. The sources (`companies: 'several'`, provider `northstar.together`)
| Source | One row | Time |
|---|---|---|
| Several companies as one | what one account of one company holds, or a difference between two | period; the balance sheet stands at its last day |
| Posted lines of several companies | one posted line, with company, shared line, day and entry number | period |
| What does not match between the companies | two companies, what each says, the difference, why, the two papers | period, at its last day |

- **Columns of the first:** statement, group (in the order of a statement), shared line, company, account number, account, what it is, currency, and three amounts that add up: **In the companies**, **Taken out between them**, **Together**. Income and assets stand above zero, costs, debts and equity below: the income statement ends at the result, the balance sheet at 0.00. That 0.00 is the proof that it balances. **What it is:** own books / differs between two companies. A third answer, "difference from other currencies", is kept for CURRENCY-1 in ONE place, `currencyDifference()`; it gives no row today.
- **Way down:** the second source, a report beside the first: the same shared line and company, then each entry by its number. The compared period is the block's own. **Ready-made reports** (data, as in `ready-source-reports.ts`): income statement together, balance sheet together, entries behind them, what does not match. A company opens and changes them. **Widened for every source:** `companies: 'several'` was declared and read by nobody. The block now asks every right of the source in EACH company and gives the engine only the companies that passed. A column a person may not see in one of them is kept in all.

## 2. The shared lines
- A list of the company's own: any own record type, one per company, no stages, with a **required** text field for the account number and a **required** text or choice field for the line. Forms, rows from a file and the assistant fill it as any list. The report says once which list it uses, by the choice CASH-BASIS-1 made (`chooses`): "Accounts stand on the lines of: Account lines (Account, Line)". No default; a report without it says so in words. Two reports may use two lists: two ways to group.
- **An account without a line is named:** "No shared line: 6100 Rent of the shop", a line of its own under its group, with its amount. One that stands on two lines counts as without a line and both are said. One shared line keeps income and costs apart: the group follows the kind of the account, never the name of the line.

## 3. Who is in it, and who sees it
- **A company is in it when its list holds a row.** That list is read only where this person passed every right: the statements, the entries, and the whole list with both its fields. Of any other company nothing is looked up, not even whether it has rows. **"Not everything is shown to you" goes by the rights alone:** it stands whenever the tenant has a live company in which this person lacks one of them, in the list or not, or sees only a part of its list. The page is the same to the letter whether that company has rows or none. No name, number or amount.
- A company this person may read, with books and without a row, is named: "Not in it, because none of its accounts stands on a shared line: X." Fewer than two left: refused in words. **A company of somebody else can never be put in:** companies come from the rows of this tenant, never from a request, and the database refuses any other.
- **Two currencies: refused before any figure,** with each readable company and its currencies. Nothing is converted.

## 4. What cannot be taken out
Each stays in the figures and is a row of the third source. **The engine says it as a sentence with every read**, whatever the report filters, sorts or shows: an account without a line, a company not in it, and through when each company's books are closed too.
| Case | What is said |
|---|---|
| the pair's accounts differ | North says South owes it 512.50, South says 500.00: 12.50 differs; a line of its own in the balance sheet |
| an invoice and its linked bill are not open for the same | both numbers, both amounts, the difference; the smaller one is taken out |
| a linked bill that is a draft | the invoice number, its amount, "no linked bill that is booked" |
| papers and books disagree, or stand on several accounts | the amounts, and why nothing was taken out |
| papers or credits this person may not read whole | the two companies, "could not be read whole"; no number, no amount |
| two companies that set no accounts for each other | said once for the pair |
| income and cost that do not go out | the paper, both amounts, and why (section 6) |
| a credit that the two do not have alike in this time | the invoice, and what is known of it: what each took off, or only the one |
| credits used on no bill, or no invoice, the two companies share: waiting, paid back or used elsewhere | whose they are, for whom, how much, and that costs, or sales, are too low by them |
| a kind of papers whose design is gone | its name, to whoever may read that type; that nothing of it is taken out |
| of any time before the last day: goods in stock that are not tied, a gain that could not follow, goods in the stock of both | how much stock and equity are, or may be, too high, and the invoices |
| an issued invoice from which no bill stands | its number and amount |

## 5. One bill over several companies
Blocks make it for one other company per bill today (`declareDocumentGeneration`, target `bill`, customer from a link of the bill). For B **and** C it cannot. Widened, for every record with lines: **the customer may come from a link on the billed LINE.** One press reads the lines, leaves out those without a customer, and makes one DRAFT invoice for each customer. All of them or none, in one transaction.
- Then the ways that are there: a person issues each invoice (its own yes), "Make the bill at the other company" (0385) makes the draft there, a person issues that. Nothing is posted by the split. **Once:** the supply key per line and its consume-once stand as they are; a line billed to B is not billed again when its link is changed to C. A voided invoice frees its lines, as today.
- **A share of a line:** the percentage typed at the press, as today; the rest of that line stays with the same customer. A line for B and C is entered as two lines. Said on the form. **Tax:** untouched. A taxed invoice, or a registration in either company, is refused by 0383 and 0385, in their words.
- The paying company keeps the whole cost and has the invoices as income; slice 2 takes both out. Whether such income should lower the cost instead is the accountant's question.

## 6. Slice 2: income, costs and goods between the companies
`goods-between.ts` works it out in whole cents; 0408 only gives the facts, in the same snapshot as the statements.
**What ties goods to papers.** Selling side: a bill of what was taken names the slip line of each of its lines. Buying side: a bill made by 0385 **cannot clear an arrival** (it may only copy links that all companies share), so the one stored tie is "Add cost to stock" from that bill: goods arrive at 0.00, the bill is their cost. Without such a tie: named, never guessed.
1. **Income and cost of linked papers** go out together, whole or not at all. Is a half outside the time shown, both stay and it is said.
2. **The gain** is what the bill put into the buyer's stock less what the goods cost the seller. It stands in the stock of that item and moves by the moving average of the books; the last piece takes the last cents.
3. **It travels.** A movement whose other side is a cost lowers that cost. A sale to an own company, or a move at cost, takes its part along: goods from a third own company, or sold back, count at what the first one paid. Each company's book runs in its own order; a circle that no order explains is named.
4. **What cannot follow the goods** (made into something else, onto an account that is no cost), and a bill booked there to something that is neither a cost nor goods in stock, is a line in the result, "Gain between own companies that could not be taken out". Sales are out all the same.
5. **Sent back** on both sides: what the goods had cost comes home and goes out on its day; the gain left at the buyer is what stands there above what the rest cost the seller. On one side only: named with that cost. **Credits** go out by themselves, on their own days, where both sides have the same; a buyer's credit is known when it names the bill or is used on it. What of it is used on no bill the two companies share is named for the pair with its amount: while it waits, when it was paid back, and when it was used on a bill that is not linked.
6. **Earlier times:** stock is lowered by the gain still in it on the last day; a time's cost changes only by what left in it; equity has the line "Gain between own companies still in the goods", also when invoice and bill lie in two times, so the balance sheet ends at 0.00. A cost added after a part was sold is split as the books split it.
7. **An own company this person may not read** is neither taken out nor told. **Too much to be read in time:** the statement stays, and says that nothing between them is out.
**Left out, and named where it can be known:** goods sent and not billed yet (a slip names no own company); an invoice typed by hand or billed by the whole line (no slip line); a cost added to the seller's goods after they were sold; equipment sold between them.

## 7. Once-only, two at once, undo, a changed design
- The reports write nothing. The books and the goods are read in one snapshot; the papers are read right after, and are taken out only where they agree with the books (0380's rule), so a posting in between is said, not counted. The split locks each supply key as one bill does; two presses at once: the second reads that it is billed. The list or one of its fields is taken out of the design: the report says that its list is gone and shows nothing. Removing the report leaves list and rows.

## 8. Costs and limits
2 to 50 companies, 500 lines a statement, the block's own time: above it a refusal in words, never a part. INTERCO-REPORT-1 measured 3 companies with 50,000 entries each as refused through the 2-second limit; no limit is raised here. Three with 10,000 each and a comparison: 1.5 s; papers and credits as measured above. The rights are asked once for each company of the tenant.
**Left out:** minority shares, ownership in percent, converting currencies, entries made only for the combined statement.

**Limits, in plain words.**
- *Goods billed by hand that went on to an own company are said for ever.* Also when that company has sold all of them outside, every later balance sheet says that they may still be in stock and that stock and equity may be too high by it. Then they are not.
- *A record that stood for an own company once.* If a customer or supplier was named as an own company by mistake and put right since, its credits that are used on no shared paper are still said to be that company's, as long as the two trade. No figure moves by it; the amount said is somebody else's.
- *A credit note that names an invoice of one kind and is used on an invoice of another kind* counts whole on the first and again on the second. Seen by reading; no test.
- *A credit with tax that is used in part.* What is left is told as its amount without tax less what was used with tax: of 452.00 with 52.00 of tax and 100.00 used, 300.00 is said where about 311.50 of the cost is left. Bills between own companies refuse tax today.
- *Many companies that all trade with each other.* Inside 0408 a right costs by company and type now, no longer by pair; seven companies with 42 pairs were measured, more were not. What the linked papers still have open is still asked for each pair by itself, and that part was not measured with many pairs that all have papers. When 0408 takes too long, nothing between the companies is taken out and it is said; when the open papers take too long, the report is refused in words. Never a part.
- *A gain called lost that is not.* Some goods sold, the added cost undone, some sent back, the cost added again for the rest: the result is right, but a part of the gain is said as "could not be taken out" and the costs are higher by as much; the balance sheet goes on saying it may be too high by it. It is not.
- *The cost added again counts inside one time only.* Sold in December, undone, returned, credited and added again in January: January shows a cost that is none (400.00 for 1,000.00 billed), and says so.
- *Goods home in one month and gone from the other in the next.* The first month is too high by what they cost, and says so; the second is right and says nothing, so the two added up are too high, while both read as one time are right.
- *Credits, and what they are used on, are read as they stand today.* A credit of November used in January changes the page of November: named before, taken out after.
- *A credit used on the next bill* gives two sentences, one for each invoice. Both are true and together they cancel.

## 9. Test it yourself
In Customize: a list of your own with a required account number and a required line; the ready reports "together" that name it. Buy goods for 600.00 in one company, take them out for an order of the other at 1,000.00, bill what was taken, make the bill there, receive the goods there at 0.00, issue the bill and press "Add cost to stock". The combined income statement shows sales of 0.00, the balance sheet stock of 600.00 and 0.00 at its end. Sell half for 650.00: sales 650.00, cost 300.00, stock 300.00. Credit a part of a bill that is paid, on both sides: the report names what the other company has not used yet.
