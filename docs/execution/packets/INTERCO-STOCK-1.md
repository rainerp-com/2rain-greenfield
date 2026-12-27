# INTERCO-STOCK-1 — Goods go from one of your own companies to another with one press, at cost

Status: BUILDING
CI tier: pending full
Branch `packet/INTERCO-STOCK-1` from `packet/BATCH-279` d6b4d353a (six of seven pieces; merged again before bills, posting or press-steps are touched). Critical: stock and money of two companies.

**Question for the owner (asked by the orchestrator, answered nowhere here):** may a company let a role of its own do this? Prepared in ONE place, `north_star_internal.stock_company_move_right(company)`, which today asks only the present rights. Closed.

## Exists and is reused
- Stock kernel `#post`: an adjustment document with its lines, holds, numbers, lots, closed periods, read-back (`postAdjustment`). Several postings in one transaction: `postUnitExchange`; a record write inside it: `writeTogether`.
- Value of what leaves: `stock_ship_relief`, the one function of a shipment, an issue and a shortage. Booking by a claim: `stock_book_difference`, `stock_books_claims`, `ledger_write_entry` (0103 stays shut). Exact mirror and "left since": the same function's undo.
- Pair accounts, live companies lower ID first, right in both: 0185 and 0189. The one exception to one entry in a transaction: 0185's, for two different companies in order.

## New
1. **Two ordinary documents, one press.** One inventory transaction (adjustment) in each company, made and posted in one transaction, tied by one row in `platform.stock_company_moves`; `platform.stock_company_move_undos` for the way back. Both rows are immutable.
2. **At cost.** The database works out the cents of each line under the stock locks and keeps them in that row. The sending half must relieve exactly them; the receiving half takes exactly them, never an average. Sending: due-from / stock. Receiving: stock / due-to. Reason `stock.companyMove`, mirror `stock.companyMoveMirror`.
3. **Both or neither, in the database.** A deferred check on the row wants both documents posted, the same lines with opposite sign, equal cents and an entry in each (none where all is worth 0.00, none where neither company keeps stock in its books). A half that names no such row is refused.
4. **Undo:** two mirror documents dated now, once. Refused by name when the goods, a number or a lot left the place they came to, or took part in a cost since.
5. **Page** `/?companyMove=…`: from, to, lines with number; review with both sides and both entries; one yes bound to a digest. Links on the page of a place and of an item. The documents' own pages name the other side only to who holds both companies.

## Doors and functions
- New, for the application login: `platform.stock_company_move_preview`, `_hold`, `_begin`, `_undo_begin`, `_read`. Each asks the pinned release, `intercompany_post` and the right to post stock documents in BOTH companies; "not yours" and "not there" are one refusal.
- Stated again from their last text, one branch each: `stock_check_fresh` (0309), `stock_finish_difference` (0309), `stock_book_difference` (0330), `stock_books_reconcile_movements` (0348), `stock_difference_read` (0309). Migration: next free (0362 here, provisional; STAGE-BILLS-1 takes that number).
- Kernel: `postCompanyMove` (two halves, one transaction); an adjustment line may name the movement it takes back, reachable only from there.

## Refused in words, nothing moved
Only one of the two keeps stock in its books · no pair accounts · a sales tax registration that has not ended in either · another currency · a closed month or stock period in either · short, held, booked or promised · a quantity that needs an approval · a number missing, or a lot with another date there · figures changed since the review.

## Rights and closed
Exactly the present ones, in both: make and post a stock document, `intercompany_post`. Who holds one company gets no link and the same answer as for a company that is not there. Closed in the real sign-in by the installer's word `companyMoves` (`staff open-kinds`, as `stockTransfers`); it is no change kind of Customize, so the closed-part functions get no row.

## Locks
All stock keys of both companies in the serializer's one order, before anything else; then release and policy; then the companies, lower ID first; then for the lower company ALL of its document, posting and entry, and after it the other. Two people in opposite directions wait and never circle.

## Meets
INTERCO-REPORT-1: only balance sheet accounts of the pair, so its eliminations hold; nothing to add to its list of income and cost. INTERCO-BILL-1: a price is its invoice; an invoice's goods must not be moved here too. NUMBERS-MANY-1: one number in one line here. LINES-FOLLOW-1: a held line keeps its goods.

## Not in it
Goods on the way for days, a rental unit that is equipment in the books, a price above cost.
