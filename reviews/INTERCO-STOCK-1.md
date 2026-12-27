Verdict: REVISE
14c63037553782f4c2ef33bb5521edb6c63b8dda

# INTERCO-STOCK-1, design read

Read with git only: the brief, the design record, and the functions it builds on at this commit. Nothing was run.
The shape is right: two ordinary stock documents, one transaction, one row that ties them, cents worked out once and used on both sides, no second engine. Five points must be in the design before the posting is written. Each is small.

## Blocking

**1. Locks: with "all of the lower company, then the other", a move and an ordinary sale can circle.**
- Every stock movement takes one key for the whole environment when it is written and keeps it to the end (`advance_semantic_aggregate_generation`, 0020/0033). In `#post` the company's stock period row is locked BEFORE that (`enforcePeriodLock`, `FOR NO KEY UPDATE`, inventory-posting-service.ts:3069 and 6714; `insertMovement` at 3264).
- Scene: the move has written the half of company A and holds the environment's key. Somebody sells another item in company B: he holds B's period row and waits for the key. The move now wants B's period row. Both wait for each other, and one of them is thrown out. The stock keys do not help: it is another item. Nothing is booked wrongly, but the promise "wait and never circle" is not kept, and a busy company loses sales or moves.
- Cure: take everything both halves need before the first movement, in the order the kernel already names (posting-kernel-guarantees, "several entries whose locks were ALL taken before the first"): stock keys of both companies; release and policy; the live companies; both draft documents with their numbers, lower company first; the item rows, once, by ID; BOTH stock period rows, lower company first; BOTH books rows (`ledger_companies`, `FOR NO KEY UPDATE`), lower company first. Only then half one and half two.
- The writer refuses a second entry in one transaction (`ledger.oneEntryPerTransaction`). The design says "0185's exception" but not who makes it. Name ONE inner function that lets the second entry through, after it has read from the stored move row that both companies are the two of this move, that they stand in order, and that both books rows are held. The kernel in TypeScript never clears the marker itself.
- Tests: a move beside a sale of ANOTHER item in the second company, stopped after the first half; two moves in opposite directions with different items; a move beside a cost added to the same item; a move beside a month close in the second company.

**2. The day: one moment can be two days.** 
- A stock entry takes its day from the moment and each company's own calendar (`stock_difference_day`; `ledger_write_entry` accepts no plain day for a stock entry). Scene: 31 December, late; the shop's day is still 31 December, the rental company's day already 1 January. 24.50 is owed to the shop in December and owed by the rental company in January. "All companies together" at 31 December does not come to 0.00, and the two may even stand in different years.
- The design does not say which moment the move has at all; it says it only for the undo.
- Cure: say that both documents carry the same moment, the moment of the yes (no day in the past in this packet, or the rules of a late day written down for both). Both days are worked out under the locks, and when they differ the press is refused in words with both days. The same for the undo.

**3. A cost that comes after the move.** 
- Scene with the brief's figures: 12 filters at 4.90 = 58.80, 5 go over for 24.50. Then the supplier's bill says 5.90. Of the 12.00 more, 7.00 goes into the shop's stock (34.30 becomes 41.30) and 5.00 into the shop's COST OF SALES, though the shop sold nothing and the five filters lie in the rental company. That is what `stock_cost_trace` does today with everything that is gone. "No result in either company" is then not true, and the design says nothing of it.
- Worse with an undo afterwards: 24.50 comes back, the shop has all 12 filters at 65.80 instead of 70.80, and 5.00 stay in cost of sales.
- Cure, without a new engine: (a) say it: a later cost or price difference stays with the sending company and is a cost there; the review says so in one sentence when goods of this item still wait for their bill or may still get a cost. (b) "took part in a cost since" must be asked in BOTH companies: the undo is refused by name while a cost added or a bill's difference of the item in the SENDING company stands after the move. (c) Tests with exactly these figures, both ways, for freight added and for a bill's price.
- Following the five filters into the other company would be a piece of its own. See the question for the owner.

**4. Hidden costs.** The review shows "both sides and both entries", so amounts, to everybody who may press. Today a stock difference shows no amount to somebody who may not read what items are worth: he gets the lines without amounts and a digest that holds none (`stock_difference_costs_read`, `stock_difference_unseen`). Without the same here, somebody without that right reads the cost of any item by moving one piece.
- Cure: amounts in the review, on both documents and in every refusal only when the person may read the costs in BOTH companies (the cents are the same on both sides); otherwise the present "withheld" way. Test: right to press, no right to costs: no 24.50, no 4.90 and no digest from which it could be guessed.

**5. The assistant and robots.** `ledger_may` lets an assistant through that works for a person who holds the right (0157), and a stock document may be approved by a person and carried out by another. The design does not close this.
- Cure: `stock_company_move_right` says no when the signed-in account is an assistant (`platform.is_ai_employee`, as 0193 and 0200 do), all five doors ask it, and the page is in no list of the assistant's tools. Test: an assistant with an issuance for a person who holds everything: the same refusal as for a company that is not there.

## Judged and right

- **Both or neither:** one transaction, a deferred check in the database that wants both documents, opposite quantities, equal cents and an entry in each; a half without its row is refused.
- **Cents:** 5 of 12 worth 58.80 are 24.50 and leave 34.30. Three of 100.00, one by one, give 33.33, 33.34 and 33.33: the sender's rule rounds half up on what is left, and the last takes the rest. The sum is 100.00. Two lines of one item share by largest remainder (`stock_ship_relief`). The receiver takes the row's cents and never its own average; this needs its own branch in `stock_difference_value` or beside it, because today goods found come in at the average when one is known. Add that function to the list.
- **Accounts:** the pair's own accounts are of the kinds other current asset and other current liability, so the writer takes them as they are. No new ledger role is needed, and the stock gate (0103) stays shut through the claim. INTERCO-REPORT-1 takes out exactly these accounts, so together 0.00, once point 2 holds.
- **Rights:** the present ones in both companies, one refusal for "not yours" and "not there", nothing new given. One place prepared for the owner's answer. The installer's word `companyMoves`, in the way of `stockTransfers`, closes the real sign-in.
- **Refused in words:** the list is complete for tax, other currency, books in one only, missing accounts, closed months. Serial numbers and lots are moved and not refused, as the brief asks; the kernel holds one number once in a company, under the item's lock. Add: numbers are not switched on in the receiving company (today `INVENTORY_TRACKING_SWITCH_OFF`), and one of the pair's accounts is switched off.
- **Generic:** nothing is named after a trade; the figures cover two.

## May be built at once

The table and its immutable rows, the deferred check, the cents of a line under the stock locks, the receiving branch that takes them, the refusals, the page with links, the red tests with the brief's figures and those above. The two halves and their entries only when points 1 and 2 stand in the record; the review page's amounts only with point 4.

## Tests owed beside those above

- An undo after the receiving company sold one of the five: refused by name; after it sold one of its OWN older filters of the same item: the present rule refuses too (a take after the arrival took a share), so the words must fit that case.
- The sender's average moved between review and yes: refused, nothing moved.
- A unit booked for later, a line's hold, goods promised to a record: none leaves.
- A line worth 0.00 beside one that is worth something; everything worth 0.00: no entry on either side.
- One half posted by the ordinary adjustment door with the move's words: refused.

## Join

- The five functions it states again have the same last text in 280 and 281 as here, except `stock_books_reconcile_movements` (0348, already named). Look again at the join, and give the migration the next free number.
- BILL-PRICE-1: point 3. INTERCO-REPORT-1: nothing to add. LINES-FOLLOW-1 and NUMBERS-MANY-1: as the record says.

## Filed (no round)

- Where neither company keeps stock in its books, the goods arrive without a known cost; one sentence in the review.
- The place that receives should be one the receiving company uses, if places say so.
- The record says "live companies, lower ID first" in two places; it means the companies' own rows, not their books rows. Name both.
