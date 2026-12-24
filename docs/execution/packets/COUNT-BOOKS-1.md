# COUNT-BOOKS-1 — a count, scrap or damage posts its difference in a company that keeps stock in its books

Status: BUILDING (code complete; gates and controls running)
CI tier: pending full
From `origin/main` 28e63b0b0. Critical: money and stock. Design accepted in `claude/review-COUNT-BOOKS-1`; its rulings D1-D7 are built. Migration `0294_stock_differences.sql`: the runner refuses a gap, so the join renumbers it to the reserved 0304. No new permission, no Customize change kind, no reader rung, no change to the built-in release.

## What it does
- **The account.** New core role `northstar.ledger:role.stock_differences`, among the costs (owner, 24 December; ADR-0093 amendment). No starter chart has it: each company adds one with "Put account". None, or two active ones: said in words, nothing posts. It is an origin account: no journal, bill or credit touches it.
- **The entry.** Own numbers: 7 at 2.67, counted 6: debit Stock differences 2.67, credit Inventory 2.67, and 16.02 is left. Found: the reverse. Two lines per difference, one entry per document, dated the day of the press; the day counted stands beside it (D4).
- **What it costs.** Missing: the item's average over all places, the relief a shipment takes; the last unit takes the last cent. Found: that same average before the document. The same item short here and found there brings back the very cents that left (D3). Found with no known cost: Post waits and asks for a cost for that line, only from a person who may read what items cost (D1); 0 has to be typed. The cost and who stated it stay readable on the count.
- **Before the yes** the Post dialog says the amounts, worked out by the same database functions and rolled back. The yes is bound to a digest of them: figures that changed are shown and asked again (D2). A person without the right to costs reads that amounts are not shown: no amount, no entry number, no digest (D7).
- **Correct** is a new count with its own difference. **Reverse** is the exact mirror; refused when what was found has left since.
- **Refused in words, nothing written:** stock moved at this place after it was counted; a closed day; units held for an order (which one); a unit booked or out on hire (which booking), by scrap and by a count; a serial product without its number; opening stock; two currencies in one document; a second press.
- **A unit that was scrapped or counted missing** is not booked again, alone or in a class (D5). Found again or the count reversed: free as before. Its history stays.
- **Closed in the real sign-in** until its own review: `STAFF_ERP_COUNT_BOOKS=on` opens it (`docs/operations/staff-signin.md`). A company without stock in its books takes none of this path.

## Functions that name `mergeOut` (the reader's question 2)
Stated again with the differences: `stock_movement_complete` (fact, outcome and cost must agree), `inventory_book_history_movements` (what the value page may trust), `inventory_value_costs_movements` (who reads a cost), `stock_books_reconcile_movements` (each difference against its two ledger lines), `stock_cost_movements` (their order for late costs), `stock_require_append` (nothing before a later valued movement), `stock_require_receipt_returnable` (units used since), `stock_ship_relief` (order, and the average out).
Left as they are: `stock_book_merge`, `inventory_document_matches`, `inventory_finish_document` (write or prove merges only); `stock_cost_items` (which items a merge joined); `stock_cost_trace`, `stock_cost_undo_plan`, `stock_finish_undo_plan` (go by quantity, so a counted loss is already stock that left; they name the merge only for its pair or its own sentence).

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

## Controls (`test/evidence/COUNT-BOOKS-1.expected-red.json`), 15, each run red and restored here with the repository's runner
`count-books-found-average`, `count-books-unknown-cost-zero`, `count-books-cost-right`, `count-books-amounts-withheld`, `count-books-figures-changed`, `count-books-mirror`, `count-books-account-origin`, `count-books-closed-day`, `count-books-one-average`, `count-books-booked-unit`, `count-books-gone-booked-again`, `count-books-closed-in-sign-in`, `count-books-other-company`, `count-books-review-moved`, `count-books-second-press`.
Older controls: 40 pointed at definitions this migration states again and now name 0294. 37 kept their text. Three follow a line that gained the new effects: `merge-cost-shown-too-widely`, `merge-live-clause-lost`, `ship-books-pool`. MERGED_LINE

## Gates run in the lane
- Typecheck, eslint and prettier on the touched files, `regen-shared --check`, `check-schema`, `compile-app-release --check` (built-in release unchanged) and the company rule pins (unchanged): green.
- New PostgreSQL files: `count-books` 11, `count-books-together` 8, `count-books-scrap` 6, `count-books-units` 3, `owner-clicks-count-books` 1 (the clicked journey: missing, damaged, found with a cost, reversed). New unit file `stock-difference` 5. All pass.
- Neighbours, all pass: stock books, receipts, late costs, finishes, merges, supplier returns and credits, valuation, reconciliation, stock account setup, stock counts (11), the posting kernel (19), booked stock and numbers, booking availability and classes, units out of service. NEIGHBOUR_LINE
- Architecture suite: 420 pass. Six fail in this machine; five of them (matrix and lease tests) were seen failing the same way on `origin/main`, the sixth, "the wrapper refuses when it cannot record its own lease", did not get its turn there in the time given.
- Under load some suites ran into their own time limits here; each passed when run again alone.
- **Not verified:** full CI; the 37 re-pointed older controls were checked to name live text, not run red.

## Test it yourself
1. Company page of a company with stock accounting: Put account, code 5200, kind `stock_differences`.
2. Receive 7 at 2.67. Stock counts, New, Start counting, enter 6, Review, Post: the dialog says CAD 2.67 goes from Inventory to 5200 Stock differences.
3. Inventory value shows 6 and 16.02; Bookkeeping shows the same on 1200, and 2.67 on 5200.
4. Inventory transactions, New, reason Damaged, quantity -1, Post. Then Reverse on the count: both pages follow.
