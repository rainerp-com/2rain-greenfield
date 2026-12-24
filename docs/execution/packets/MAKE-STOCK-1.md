# MAKE-STOCK-1 — what an order made goes into stock at what the order cost

Status: BUILDING (design, ready to read; no code yet)
Base `packet/BATCH-263` 088454c48. Tier Critical (stock, books). Migration `0288_stock_finish`, operation reader 201. No new account, posting role, or person's right beyond the one every receiving document already has.

## Start
- **Exists.** Parts leave stock at cost and post `cost of sales` naming the order (0202). An outside bill's line posts its expense naming the same order (0188). A cost can be put on goods already received, as one entry that credits the account it stood on, with undo, moving average, merges and the check of the books (FREIGHT-COST-1, 0261). A receipt with its own lines, places and serial numbers; its goods can go back.
- **Missing.** A receipt whose cost is what its order gathered. Looked for in the code, the records and the unmerged branches: only named as a follow-up (PRODUCE-1).

## The books, with existing accounts
Until something is finished, everything the order used stands on it as cost of sales or expense, as today. Finishing is ONE balanced entry. For 4 bars at 12.50, 1 kit at 30.00 and an outside job of 45.00:

| account | names the order | debit | credit |
|---|---|---|---|
| Inventory asset | | 125.00 | |
| Cost of sales (the parts) | yes | | 80.00 |
| Expense (the outside job) | yes | | 45.00 |

So "work in progress" is not a new account: it is what the order still holds in cost of sales and expense. **Consequence for the owner:** between taking the parts and finishing, the month's result carries that cost. An account "Work in progress" would move it to the balance sheet; that is a new account and posting role, and is asked, not built (below).

## Design
1. **One block:** a receiving document (`documentStock/v9`, `receive`) that names an order and states no price. It `gathers`: it knows the order's own "what is made" link and "how many" field. Its last step is "Put into stock".
2. **The figure** is worked out by the ledger, once, for the review and again under the locks: the net of every posted line that names the order on a cost of sales or expense account, per account. The person's yes binds its digest; anything that moved since asks for a new look.
3. **How it is posted.** The goods come in at 0.00 through the existing receipt (no entry), and in the same transaction the cost is added to them through 0261's facts (the one entry). One without the other cannot commit. Every reader of stock value, relief, merge and the check of the books already counts those facts.
4. **Several at once or in turns.** `share = what the order holds now x finished now / still to finish`, to the cent, half up; the last one takes exactly the rest. Parts taken for five (400.00), two finished: 160.00 goes in, 240.00 stays for the last three. The page says both figures.
5. **More or fewer parts than the list:** the list never decides the cost, only what was really taken and put back.
6. **Undo** is a document that sends the goods back out of that finish, whole: the exact mirror on the same accounts and the same order. Refused in words once such goods left stock.
7. **After finishing:**
   - a later cost waits on the order for the next one; when all are finished, "Add cost to stock" on its bill puts it on what is left in stock and the rest to cost of sales (0261, unchanged);
   - what lowers the order's cost below what already went into stock (a void bill, parts put back) is refused in words: undo the finish first. One rule in the ledger, so no route can count a cost twice.
8. **Refused in words:** nothing was booked on the order; parts taken whose journal waits, or whose cost does not name the order; more than are still to finish; another item than the order makes; two currencies; a date before a cost it takes; a closed month; a company without stock in its books.
9. **Own staff's hours** are not in the books. The page has one place for them, "Hours of own staff: not counted", and posts nothing.
10. **Customize:** a box on an order type, "What it makes goes into stock", writes the document, its button on the order and the undo. The assistant drafts the same change. An app without it keeps its bytes: digests before and after.

Used by at least two trades: a fabrication shop (frame from bars), a rental yard (attachment set or trailer it builds), a repair shop (rebuilt pump back on the shelf).

## Slices
1. Finish, share, undo, late cost, races, on PostgreSQL. 2. Customize by clicking and the assistant. 3. A finished unit into the company's own fleet: serial and cost on the existing unit record, asking the person whether it becomes a fixed asset.

## For the owner (nothing waits for it)
- **Work in progress on the balance sheet?** Recommended now: no, keep the two accounts in use. Yes needs a new account and posting role.
- **Hours of own staff in the cost?** Not decided; nothing is posted.
- **Leftover parts put back after the last finish** are refused until the finish is undone. The other choice lowers the value of goods perhaps already sold.
