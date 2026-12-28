# TAX-IN-COST-1 — Tax a company cannot claim back is part of what the goods cost

Status: DESIGN
CI tier: pull request
Branch `packet/TAX-IN-COST-1` from `packet/BATCH-286` 3a11c645a. Critical: money, stock, tax, who sees a cost. One migration, provisional 0430. The owner said yes, 28 December 2026.
Rule zero: no page, block or button is made. The bill, "Add cost to stock" and "Put into stock" a company sets up in Customize give another figure; the proof runs on types the code never names.

## For the owner: rights
- No role, right or grant is new, and no function is opened to anybody.
- One thing to know: goods can have been taken for a job that the person who enters bills may not open. Their share of the tax is still booked on that job, because the stock record names it and the person chose nothing. The person is not told which job, nor how much. A price difference keeps asking for the right, as today.

## The rule
The cost of a bill line is its amount plus its own tax that is not claimed back. The line's share is the one the tax evidence already freezes (0085, 0317 `non_recoverable`). An expense, own equipment and a job take it already (0374, 0375). New: a line for goods that arrived gives it to the goods, by the one road a price difference takes (0348 `bill_price_plan`): one fact for each line, the difference and the tax together. No choice, no second method.

## The entries (tax A 5 % claimed, tax B 7 % not; 10 parts came in at 12.00)
| | received, not billed | stock | cost of sales | tax claimed | payable |
|---|---|---|---|---|---|
| A. bill 120.00 | D 120.00 | D 8.40 | | D 6.00 | C 134.40 |
| B. 4 gone before | D 120.00 | D 5.04 | D 3.36 on the record each take named | D 6.00 | C 134.40 |
| C. B claimed by half | D 120.00 | D 4.20 | | D 6.00 + 4.20 | C 134.40 |
| F1. billed at 13.00 | D 120.00 | D 19.10 (10.00 + 9.10) | | D 6.50 | C 145.60 |
| F2. 6 of 10 billed | D 72.00 | D 5.04 | | D 3.60 | C 80.64 |
| F2. then the other 4 | D 48.00 | D 3.36 | | D 2.40 | C 53.76 |
| F3. second line 5 at 10.00, tax A only | D 170.00 | D 8.40, first item only | | D 8.50 | C 186.90 |
| F4. B printed as 8.41 | D 120.00 | D 8.41 | | D 6.00 | C 134.41 |
| G1. 4 go back after A | D 51.36 | C 51.36 | | | |
| G2. the supplier's credit for them | C 51.36 | | | C 2.40 | D 53.76 |
| G3. void of any of these | every leg of its entry turned round, and the stock facts with it | | | | |

- D. A carrier's bill of 50.00: tax claimed, 50.00 can go into the goods; 2.50 not claimed, 52.50. The bill's own expense line already holds the 52.50; only the refusal goes.
- E. A bill that names a job: its line on the job already holds the tax that is not claimed, and claimed tax stands on its own account without the job. Only the refusal goes.

## Rounding
- The tax of a bill is rounded once for each tax; the lines share it to the cent by the largest remainder (0085). Three lines of 3.33 at 7 %: 0.70 as 0.24, 0.23, 0.23.
- Of a line, what stays in stock is rounded half up, the rest goes over the takes by the largest remainder (0348). Nothing is rounded twice.
- A credit: the tax given back so far, and the part of it that was not claimed so far, are each rounded on the running total. The last credit takes exactly the rest of both. A cent between the goods and the supplier's paper on the way goes to Price difference, as today, and evens out with the last credit.
- Price lower and tax not claimed can cancel to 0.00: then nothing moves in stock, and the settlement keeps both figures.

## Who may
- Whoever may issue the bill without tax may issue it with tax. The road's two rights (add this bill's cost to stock, read what arrivals cost) and its tick stay asked for another PRICE and for a PART, not for tax.
- A person who may read these costs reads each line: how much to stock, to cost of sales, on which record. Everybody else reads the one total, which their own bill says anyway, and one row "Goods on this bill" instead of the rows for stock and cost of sales. The digest covers the full entry either way.

## Locks and their order (no new one)
Issue: the bill; the assessment of its tax; the items ascending; the order; the arrivals in movement order; then everything is read and planned again and compared with the digest. Items are locked for every line that adds a cost, by price or by tax. The void takes the same items before the arrivals. A credit takes the bill's tax row, then the arrivals, as today.

## Undo
- The void is refused when goods left with a part of the tax since, were merged, or went back: the words of the price road, widened to say tax. The way out is the same: take the goods back first, or let the supplier credit them.
- Goods sent back leave at the bill's cost, tax included (12.84). The credit gives back both parts of the tax.
- An arrival on two bills with tax: a return line stands on the bill that has most of it left. More than that bill has left on one line is refused with the number, and goes on two lines. Without tax nothing changes.

## Refused, in words, each an existing refusal of the road
Goods of the arrival went back before the bill; the bill is dated before the goods came; a movement of the item waits for its booking; no cost of sales account; the job was archived; a closed month; another currency than the arrival.
The first two did not stop a bill whose tax is claimed. They stop one whose tax is not, because its cents would stand on goods that are not there on that day. **For the reader:** a bill dated two days before the goods is common. This lane keeps the refusal, which says what to do, and lists it.

## Sentences people read
- Review: "CAD 8.40 of tax is not claimed back and is part of what the goods cost." With the right to costs, after it: "KIT: CAD 5.04 goes to the goods still in stock, CAD 3.36 goes to cost of sales, for goods already gone (CAD 3.36 on Job 7)."
- With another price: "KIT: 10 EA, received at CAD 12.00 each, billed at CAD 13.00. With CAD 9.10 of tax not claimed back that is CAD 19.10 more: ..."
- Return: "Only 6 of this line stand on one bill with sales tax. Send back 6 on this line and the rest on another."
- The three sentences "a question for your accountant", and "was not claimed back in full, so it cannot be given back here", go with their refusals.

## Functions stated again in 0430, none with another signature
From 0348: `bill_issue_exact_review` (two conditions that refuse a part with tax go), `open_item_post_claim_plan`, `open_item_post_claimed`, `bill_price_plan` (the record a take named is checked for being there, not for the reader, when only tax goes to it), `bill_price_agrees`, `bill_void_exact`, `stock_receipt_position`, `stock_finish_plan` (one check goes), `ledger_mark_copied`. From 0330: `stock_cost_plan` (one check goes), `open_item_post_credit_plan`. From 0317: `tax_compute_credit`. New, internal, granted to nobody: one that puts each line's tax on its claim, one guard on a return line. No table and no column: `bill_clearing_settlements.tax_variance_minor` waits for this since 0174.
Neighbours: MADE-COST-1 states `stock_finish_plan` too, BILL-FIRST-1 the comparison and `open_item_post_claimed`; the changes there are one check, two conditions, and three lines.

## ADR-0093
Amendment of 2026-12-28, at most 12 lines, with the code: settled is the cost of goods, freight and made goods. Not settled: tax a company works out itself, tax in a bad debt, tax on advances, tax between own companies.

## Controls planned (money, stock, rights only)
tax into the goods and not left out; gone part on its record; claimed tax never in the goods; price and tax once each; a part keeps its own tax; items locked for tax alone; sent back with its tax; credit's two parts; void whole; no split shown without the right; the road's rights still asked for a price.
