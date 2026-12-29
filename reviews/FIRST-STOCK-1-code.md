Verdict: ACCEPT
58ca06a9d96b276f785f62c222489c144726dfed

Read with git only: 725747fea4 to this head, the record, the brief. Nothing was run.
No must: nothing books wrong, twice or without an account. Before it lands: words in the notice (B) and the owner's sentence (7). One decision (A).

1. **By hand.** 40.00 + 37.50 = 77.50; moved, 77.50; one less at 4.00, 73.50; a scrap at 12.50, 61.00 (9 for 36.00, 2 for 25.00); 10 at 8.00, 141.00 (19 for 116.00); rolled back, one less at 6.11, 134.89; active again, 10 at 8.00, 214.89 (28 for 189.89, 2 for 25.00). Differences 16.50 before the first type. The test asks for the same figures.
2. **Why the condition stood there.** The record is right: the choice posts nothing, but from then on every movement needs a cost, and only an arrival could state one. Opening stock states one too. A movement without a cost is still refused at the commit. Two people at once: the second waits for the company's row, then reads "already set up" or "already chosen". A count beside the choice: either the count is first and the choice is refused, or the choice is first and the count without a cost is refused. The locks are those of before.
3. **Stock has moved already.** The refusal is true, and comes at the review now. The five lines on what a way in would need are fair. Dead ends: see B.
4. **Never in the books.** Accounts, counts and moves: unchanged. Only the rule about averages after a rollback (A) reaches such a company too, where it keeps costs.
5. **Rights.** The same right chooses the accounts, a person only, never an AI employee. Before the first type nobody is shown an average or a stock value, the owner included. The refusals name no figure. The standard cost typed on an item stays the one exception, and the limit is told rightly now.
6. **Migration.** Compared with 0170 and 0193 line by line: one more way in, the accounts alone, one more fact read. Callers, grants and lock order as before; two new inner functions taken from PUBLIC; no table is changed, so existing data stays. Batch 288 states none of the five functions again. It holds 0405 to 0407: renumber both this one and FINISH-COST-1.

## A. To decide: a trial that was rolled back
The last read left this open and the brief closed it. The price is higher than it looked. A company tries a second arrival type, nothing comes in, it rolls back. Every role that could not read the trial sees no average from then on and cannot finish goods into stock. A role made later can never be given that read while the type is out. If the company builds the type again under another name, the old one still counts. The only way out is to activate a type nobody wants, give its read, and roll back again.
What it protects is an average with nothing of that type in it, which the role saw before the trial.
**Advice: open it again.** Ask for a type by which nothing came in only where no source is left (FINISH-COST-1 does that), not in `inventory_valued_route` and `stock_cost_right`. If it stays, the sentence before a rollback must say that roles made later cannot finish goods.

## B. Before it lands, words only, no new read
The choice is for good, so the notice before the yes has to name what stops:
- **Stock actions of the design that count pieces only.** They are refused from then on, and such an action cannot be switched to "with cost" later: the record type has to be made again. On the first day these are the only takes a design can have. The refusal then says "use the button that takes or receives the goods", and there is none.
- **A first month that is closed.** Opening stock is booked on the day before the books start. If that day is closed the notice sends people to a count that is refused; an ordinary count works, but books the goods as a stock difference, so as profit. Say the day, and that the month has to be opened first. The refusal's "count again on an open day" does not help for opening stock.

## Should, no round
- The first count in a company outside the books is what locks it out, and nothing is said there. One line on that count's page would reach more people than the company page does.
- Goods between own companies: in a design without any stock action the check still looks for the quantity by the old way (0384), so such a move fails as a whole. Use `stock_quantity_column` there.
- The test does not ask for the average between the opening stock and the first type. One line: nobody, the owner included.

## 7. The owner's sentence: true, not whole
Missing: that the choice is for good, that nobody sees an average before the first type, moves between own companies as above, and what a role made after a rollback cannot do. Proposed, as the code is now:
"Once opening stock is switched on, whoever may set up stock accounting can put a company's stock in its books before any record type brings goods in at a cost; that choice and its two accounts are for good. Until such a type is live, only the owner (the owner's seat of that company, or every right to read there) types and reads what goods cost in counts, opening stock and corrections, and in moves between own companies once the design has a stock action; nobody, the owner included, is shown an average cost or a stock value. Once one is live, only who may read all such types sees costs. After a rollback only who could also read the type taken out sees them, even if nothing came in by it, until it is active again; a role made later cannot get that read, and cannot finish goods into stock."
If A is opened again, "even if nothing came in by it" holds only while no such type is left.
Rule zero: no type is named. Controls: both fit their claims. Fourteen older ones that follow the text to 0406 were not run in the lane; run them.
