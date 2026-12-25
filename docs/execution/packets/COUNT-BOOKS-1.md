# COUNT-BOOKS-1 — a count, scrap or damage posts its difference in a company that keeps stock in its books

Status: BUILDING (accepted at dc8519e39, its one condition met; the last controls running)
CI tier: pending full
From `origin/main` 28e63b0b0. Critical: money and stock. Design accepted in `claude/review-COUNT-BOOKS-1`; its rulings D1-D7 are built. Migration `0294_stock_differences.sql`: the runner refuses a gap, so the join renumbers it to the reserved 0304. No new permission, no Customize change kind, no reader rung, no change to the built-in release.

## What it does
- **The account.** New core role `northstar.ledger:role.stock_differences`, among the costs (owner, 24 December; ADR-0093 amendment). No starter chart has it: each company adds one with "Put account". None, or two active ones: said in words, nothing posts. It is an origin account: no journal, bill or credit touches it.
- **The entry.** Own numbers: 7 at 2.67, counted 6: debit Stock differences 2.67, credit Inventory 2.67, and 16.02 is left. Found: the reverse. Two lines per difference, one entry per document. A count is dated the day of the press, and the day counted stands beside it (D4). Scrap and damage keep the date the document states, and the dialog names that day.
- **What it costs.** Missing: the item's average over all places, the relief a shipment takes; the last unit takes the last cent. Found: that same average before the document. The same item short here and found there brings back the very cents that left (D3). Found with no known cost: Post waits and asks for a cost for that line, only from a person who may read what items cost (D1); 0 has to be typed. The cost and who stated it stay readable on the count.
- **Before the yes** the Post dialog says the amounts, worked out by the same database functions and rolled back. The yes is bound to a digest of them: figures that changed are shown and asked again (D2), and a yes without a digest is refused before the first fact, whoever sends it. A person without the right to costs reads that amounts are not shown: no amount, no entry number (D7). Their digest is made of which movements and later costs the items have, so no amount can be guessed from it, and it changes when the amounts could.
- **The assistant** has no place for these figures, so it plans no such posting: it says to open the document and press Post there. A transfer stays its to post, once it exists.
- **Correct** is a new count with its own difference. **Reverse** is the exact mirror; refused when what was found has left since.
- **Refused in words, nothing written:** stock moved at this place after it was counted; a closed day; units held for an order (which one); a unit booked or out on hire (which booking), by scrap and by a count; a serial product without its number; opening stock; two currencies in one document; a second press.
- **A unit that was scrapped or counted missing** is not booked again, alone or in a class (D5). Found again or the count reversed: free as before. Its history stays.
- **Closed until opened by name**: `staff open-kinds stockDifferences --ruling ...` writes the stored word the database asks, in `stock_check_fresh` and in the preview; no word is no. There is no program setting. It opens the whole customer, as every part does, not one company. A database without a staff sign-in, such as the local demo, has no such word and stays closed. A company without stock in its books takes none of this path.

- **A cost that arrives later** (freight, labour, a finish): the lines of one item on one document count as one movement of their sum, as they are booked. One machine at 5,000.00 moved -1 here and +1 there, then 300.00 of freight: Inventory 300.00, the machine 5,300.00, whatever the line ids. Taking that freight back works too. Found on a later, separate document: the first one was a loss, so its part goes to cost of sales.

## The full review, round 1 (REVISE), and what changed
1. Closed in the database too (above). 2. No yes without its figures; the assistant sends the person to the document. 3. Late costs on goods that only changed place.
Smaller, done: a found cost only in the currency the product already has; who reads costs also where stock comes in by the built-in receipt alone; an entry of nothing, and an empty set of facts, only for counts, corrections and adjustments; the scrap dialog names its day; `stock_units_gone` forgets what was reversed; the stored yes names the confirmation it was (`confirmation`; its own key stays new for each try, because a count is booked at the instant of the try).
Found while repairing: in a design that reviews its transfers an adjustment is reviewed the same way; that review now shows what it books and carries it.

## Round 2 (ACCEPT at dc8519e39) and what came after
- **The condition is met:** the eleven older controls whose text this migration states again (7 of FREIGHT-COST-1, 4 of MAKE-STOCK-1) name it now.
- A refused adjustment is still reviewed: the review gives the reason in place of figures, and Post refuses it again. Found without a known cost, it says that this review has no place to type one and that a stock count asks for it.
- The assistant asks about figures only for a posting that can book a difference.
- New tests: another company is never asked what a count would book; a find that such a review cannot value.

## Functions that name `mergeOut` (the reader's question 2)
Stated again with the differences: `stock_movement_complete` (fact, outcome and cost must agree), `inventory_book_history_movements` (what the value page may trust), `inventory_value_costs_movements` (who reads a cost), `stock_books_reconcile_movements` (each difference against its two ledger lines), `stock_cost_movements` (their order for late costs, one movement per item and document), `stock_require_append` (nothing before a later valued movement), `stock_require_receipt_returnable` (units used since), `stock_ship_relief` (order, and the average out).
Left as they are: `stock_book_merge`, `inventory_document_matches`, `inventory_finish_document` (write or prove merges only); `stock_cost_items` (which items a merge joined); `stock_cost_trace` (goes by the quantities `stock_cost_movements` gives it).
Stated again for one clause, not for `mergeOut`: `stock_cost_undo_plan`, `stock_finish_undo_plan` (short here and found there is not stock that left).

## Decided here, one line each
- A late freight or labour cost on units already counted out goes to cost of sales, as for units shipped, not to Stock differences.
- 0259 lets a count say that a booked unit is gone. In the books the booking is settled first; elsewhere nothing changes.
- "Review refuses when stock moved after it was counted" and its plain sentences come from OWNER-COUNT-1, only for companies with stock in the books. Its value column was not taken: it changes the built-in page for everybody.
- A stock document keeps the date it states; when a later valued movement exists it is refused with "set its date and time to now".
- A person without the cost right may post a known difference without seeing its amount: the right to post is unchanged.

## Known and left
- Reverse says before the yes that it takes back the whole entry, without the amounts.
- The help of "Put account" does not list the new kind, and the sentences about merged items still say that the books take no adjustment: both texts are in the built-in release.
- A sold unit can still be booked and is refused only at hand-over, as before; this packet judges only what was counted out or scrapped.

## Follow-ups (from the reviews; none holds the join)
- Undoing a finish after a count or stock document moved one of two equal parts from A to B can take the other piece at A; the cents are right. A real transfer refuses this. Repair: `stock_finish_undo_plan` (its "moved since" clause) also sums counts and adjustments at that place.
- Where only the built-in receipt brings stock in, who reads costs is judged without the costs of an action that an earlier design had: rare, such a person sees the average in the dialog while the value page shows none.
- Scrap dated before a freight cost takes an average that holds it, or is refused, as a shipment does today.
- A design that reviews its stock documents has no place to type a found cost; it says to use a stock count.
- The assistant can no longer plan "make a transfer and post it" in one plan in a company with stock in its books.

## Test it yourself
0. As the installer: `staff open-kinds --ruling "my yes, today" stockDifferences`.
1. Company page of a company with stock accounting: Put account, code 5200, kind `stock_differences`.
2. Receive 7 at 2.67. Stock counts, New, Start counting, enter 6, Review, Post: the dialog says CAD 2.67 goes from Inventory to 5200 Stock differences.
3. Inventory value shows 6 and 16.02; Bookkeeping shows the same on 1200, and 2.67 on 5200.
4. Inventory transactions, New, reason Damaged, quantity -1, Post. Then Reverse on the count: both pages follow.
