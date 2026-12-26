# MOVE-IN-1 — A running business moves over: open bills and opening stock at the start day

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51870310147
From `origin/packet/BATCH-270` 50bda0f31. Critical: money and stock. Migration `0309_opening_stock.sql` (0304 on its branch). No new role, permission, ledger role, account or tax rule; no reader rung. No STOP.

## What a person sees
- **Open bills.** The owner adds "Bring in open bills" to an invoice or bill type in Customize, and says which date is the due date (or a new field "Due date" is added). Its list then has "Open bills at the start day". Rows are typed or pasted from a spreadsheet: name, number, date, due date, amount left; one currency; the total of the old system if known. "Read the bills" checks every row and names what is wrong; nothing is entered unless the rows add up to that total. After Confirm each bill is an ordinary open record that ages, is paid and is credited like any other. The page then shows all that came in, and says whether receivables or payables hold the same on that day.
- **Opening stock.** A stock count of the type "Opening inventory", with place, item, quantity, lot or serial. Post asks what one of each costs and shows the entry before the yes: Inventory against 3900, dated the day before the books start. The average cost starts from it. Reverse takes it back.
- The page says that tax inside an opening bill is not worked out.

## Worked amounts (brief's, clicked and through the database)
Customers 1,200.00 + 300.00: receivable +1,500.00. Supplier 450.00: payable. 10 at 12.50: Inventory 125.00. 3900 = -1,500.00 + 450.00 - 125.00 = **-1,175.00**; assets 1,625.00 = debts 450.00 + equity 1,175.00. The balance sheet balances.

## Who may, and what is closed
Bills: who may issue that record type; others see no link and are refused. Stock: who may post a count; a cost is stated only by a person who may read costs. Both are closed in the real sign-in: `declareOpenItemCarryIn` waits for its own review, and opening stock opens by its own word, `openingStock`. Until then a count of that type does what it did before.

## Rules
- **The same number.** It is cleaned once, when the row is read: characters nobody sees go, every kind of space (a no-break one too), single or in a run, is one space, none at the ends. That is what is shown, compared and stored; the action itself cleans it too, whoever calls it. Capitals do not matter. `INV 71`, `inv  71` are one bill; `INV-71` and `INV71` are two (nothing is guessed). For bills we owe the number counts for each supplier.
- A row is refused in words: number there already (also twice in one paste), unknown name, two of one name (every page of the search is read; if it does not end, the row says so; a person who may not see the names is told that), a date that is not 2026-01-31, a date on or after the start, due before its date, nothing left, a negative amount (credits of the old system are not brought in here), an amount readable two ways (`1.200`).
- Each bill is a record and an entry of its own, whole or not at all (the ledger allows one opening entry in a transaction). A refused one is named, the others stand; pasting all again is refused by name, so nothing comes in twice. At most 50 at one press.
- **A wrong bill**: Void, while nothing is paid on it. It ends on the day of its mirror entry, so list, statement and account agree afterwards. Its number is free again.
- **A workflow** that waits for such a document to become Open does NOT start for a bill brought in (it did; stopped, tested). One that waits for a NEW (or changed) record does start, once for each bill: the approver reads both when it is added, and the page says it before the yes.
- **Opening stock** is refused once the item moved in the company, in words. Another opening count is not a movement: a second place, any order, two people at one moment; reversing one leaves the other. Undo is refused after a movement; the page says so at Confirm, not earlier.
- **The 7 day limit on late stock** does not touch it: that limit is on a day a person types, and this day is the company's own, the day before its books start, however long ago. A closed month, a closed stock period or a sealed start still refuses. Every other stock document keeps the limit.
- An adjustment with the reason Opening points to the count. Correcting a posted opening count is an ordinary count: its difference goes to Stock differences, today; to change the opening itself, Reverse and count again.

## The full review: round 1 REVISE, round 2 ACCEPT, and what changed
B1 number cleaning (above). B2 a voided bill ends on its mirror's day (`opening_bills_taken_back`, `open-accounts.ts`; a payment that was on it for a while is open again on those days too). Points 1, 2, 4, 5, 7, 9, 10 of its list: done. For 9: 50 rows with 78-letter names send 59 KB; longer ones are told to split. Found by our own tests: a draft's page offered a bare "Carry in" button (gone); a type whose stage field is required was refused for no reason (repaired). Round 2: number cleaned in the action, names withheld said, a bill paid, unpaid and voided agrees with the account (tested), snapshot made with `C.utf8`.
Left, by name: (3) the assistant's list still gives "notYetExecutable" as the reason it is not offered carry-in; it stays withheld, the word is old. (6) `1,200` is read as 1,200.00 and shown. (8) correction of an opening count, above. (11) a supplier's bill entered later the ordinary way under the same number is not recognised as the one brought in.

## Customer B
The company-rule pins moved by additions only: an empty list `openingBillsOffers`, and the schema and words of the new kind. Prompt and release digests are the same.

## Controls (`test/evidence/MOVE-IN-1.expected-red.json`), each red and restored here
Stock: `mi1-opening-after-movement`, `mi1-opening-undone-late`, `mi1-opening-other-place`, `mi1-opening-closed`, `mi1-opening-cost-right`, `mi1-opening-closed-books`. Bills: `mi1-bill-twice`, `mi1-bill-old-total`, `mi1-bill-unread-yes`, `mi1-bill-other-company`, `mi1-bill-heading-guess`, `mi1-bill-spaces`, `mi1-bill-spaces-action`, `mi1-bill-void-day`, `mi1-bill-no-start`, `mi1-bill-second-page`.
For the orchestrator to run: 24 older controls now point to 0309, where their function was stated again (COUNT-BOOKS-1, BUILDER-ISSUE-BOOKS-1, INV-BOOKS-RECEIVE, MERGE-RECORDS-1, ORDER-SHIPMENT-BOOKS-1, X22-S1B-RAILS, X9-RECEIVE-BOOKS-1).

## Gates (Node 22.22.2, PostgreSQL in the sandbox)
- Typecheck, eslint and prettier on touched files, regen-shared `--check`, shard packing, boundaries, app release, expected-red validate (7,213 entries): clean. All 16 own controls red and restored.
- PostgreSQL, pass/total: opening-bills 18/18, opening-stock 13/13, move-in-clicks 1/1 (one clicked journey over both pages), open-item-carry-in 11/11, -customize 1/1, -install 1/1, count-books 16/16, -units 4/4, -costs 6/6, -scrap 6/6, -together 8/8, owner-clicks-count-books 1/1, document-sends-carried 5/5, open-accounts 22/22, customer-statements 11/11, stock-books-receive 23/23, stock-ledger-gates 7/7, unit-stock-books 7/7, workflow-engine-transition 7/7, migrations 10/10 (cluster in `C.utf8`).
- Unit, architecture and integration: the 153 files that name what we touched, those we changed later again. Four lists that name every such thing were extended by our entries: buttons (`learn-tour`), doors that ask for a yes (`link-set-later`), drafter exceptions (`logic-block`, 7 to 6), pins.
- Red here and on the base alike: `part-pairs` (3), `merge-points-at`, `fixed-asset-depreciation`, `learn-tour` (entries of other packets), `surface-data-binding` golden pages (NUMBER-OWN-1's script; not regenerated by us). Red only in this sandbox: 1 in `repository-hygiene` and 3 in `dependency-boundaries` (no Docker), 2 in `test-lock-observability` (it runs as root, which may write everywhere).
- NOT run: the other unit files, the 24 older controls, browser specs, GitHub CI, `check:language-coverage` (needs the run token of a full run).

## For the join
0309 states again, from 0299: `stock_check_fresh`, `stock_books_reconcile_movements`, `stock_book_difference`, `stock_finish_difference`, `stock_difference_read`. The writer is not restated: the undo of opening stock hands it the reversed lines. The schema snapshot on the base was stale, so ours also gains functions and columns of other packets.

## Left out
Tax inside an opening bill; foreign rates; closing the start day; other opening balances (bank, loans); credits and prepayments; adopting an existing record as carried. A credit note by lines cannot take a carried bill (it has no lines); one with a typed amount can.

## Test it yourself
1. Customize an invoice type with a posting rule: "Bring in open bills", approve, go live.
2. Its list: "Open bills at the start day". Paste two rows of 1,200.00 and 300.00, total 1,500.00, Read, Confirm. "Who owes us" for that day shows 1,500.00.
3. Paste the same rows again: both are refused by number. Void one and enter it again.
4. As the installer: `staff open-kinds --ruling "my yes, today" openingStock`. Stock counts, New, type Opening inventory, 10 of an item, Post, cost 12.50: the dialog says 125.00 against 3900.
5. Ship one, then Reverse the count: it is refused in words.
