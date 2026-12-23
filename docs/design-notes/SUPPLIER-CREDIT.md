# SUPPLIER-CREDIT: goods go back to the supplier, and the supplier's credit clears them

Packet SUPPLIER-CREDIT-1, on `packet/BATCH-254`. Extends BILL-CLAIM.md §4.5 (BC-5). Revised 2026-12-22 after the design
read (reviews/SUPPLIER-CREDIT-1-DESIGN.md): its ten changes are marked C1 to C10. Q1 to Q3 are ruled in ROUND-254.

## 1. What the code says

1. **The shipped purchasing screens do not touch the ledger:** `goods_receipt_post` carries no `stockBinding`, and the
   built-in bill, payment and credit are "No ledger". **The billed case therefore works on documents built in Customize,
   not on the built-in purchase order screens** (that needs BC-4). Platform purchasing gets part A only.
2. A priced arrival (`documentStock/v5`) opens one clearing row per line; a bill with a receipt comparison settles it,
   always all that is open (0181). A line is billed whole or not at all.
3. A typed supplier credit posts Dr payable, Cr one chosen expense account. It knows no goods.

## 2. The return

- `documentStock/v8`, effect `sendBack`: names one arrival, and per line one arrival line and a quantity (RETURN-PART-1's
  line shape, so LOT-SERIAL-2 can carry numbers). Its movement is a `receive` with a minus that names what it goes back
  out of (C10): 0168, 0221, 0225, `stock_require_append`, `stock_movement_complete`, `stock_ship_relief` and the
  TypeScript replay read it without being taught. `inventory_reviewed_movements`, `stock_book_document` and both
  reconciliations are taught. `stock_release_hold` never sees one: a return is not held.
- **Cents, not billed (C2).** What stays is quantity left x unit cost, rounded once; the return takes the other cents, the
  last part all of them. So the bill for the rest always fits (2 at 1.335: 1.33 goes, 1.34 stays).
- **Cents, billed.** The bill's own units and cents: the cents due for all live returned units, this one included, less
  the cents live returns took.
- **Entry:** Dr the arrival's stored clearing account, Cr stock. Never held: a closed day is refused.
- **Stored (C5).** Not billed: a settlement of the arrival under reason `stock.return`. Billed: `stock_return_credits_due`
  (the return's movement, the arrival's, the bill's claim, units, cents), because its units would exceed the arrival's.
- **Changed since the review (C6).** Billed or not is part of what is confirmed; if it differs under the lock: "Review again".
- **Moved average (C3).** Refused only when the goods left would be worth less than nothing, or something would stay on
  no goods. Way out, named and tested: take them out as used goods, at the value stock holds, and enter an ordinary credit.
  The review shows quantity, value and average that stay. `COST_LAYER_PART_CONSUMED` is not followed on purpose: it
  guards the removal of a whole receipt from an average that later issues used. A return moves its own frozen cents, no
  earlier issue is priced again, and the pool check above is what that rule protected.
- **No stock in the books (C10).** Goods leave at their arrival cost; no journal, nothing waits, no credit choice. An
  arrival from before the books: "This arrival was received before stock was kept in the books."
- **Put back (C4).** `documentStock/v8`, effect `takeBack`: names one return and its lines; goods of a billed return come
  in again at their own cents, Dr stock, Cr clearing, never more than is not yet credited. Unbilled goods: a new arrival.

## 3. The credit

| Step | Debit | Credit |
| --- | --- | --- |
| Arrival, 10 at 5.00 | Stock 50.00 | Clearing 50.00 |
| Bill | Clearing 50.00 | Payable 50.00 |
| Return of 4 | Clearing 20.00 | Stock 20.00 |
| Credit of 18.00 | Payable 18.00, Price difference 2.00 | Clearing 20.00 |

- In "New credit note": "The goods sent back". A credit names one return, each line one return line, a quantity, an amount.
- **Cents (C1).** Cents due for all live credited or put-back units, this one included, less the cents those took; the
  last part takes what is left, also after an earlier credit was voided.
- **Checked under the lock (C9):** same company, supplier and currency; amount above 0; not dated before the return; units
  at most what is not credited or put back; no tax. The review names other unused credits of that supplier.
- Own claim table and reason `credit.issue` / `credit.void`; a void is the exact mirror and the return waits again.
- **Waiting:** "Returned, credit expected: 4 EA, CAD 20.00" on the return, the arrival, the order and the supplier.
  A return the supplier refuses to credit stays in that list; the way to end it is Put back, or an accountant's ruling.
- The open bill is not lowered in the same step yet (join note for CREDIT-PART-1); the credit is used with the form there is.

| Event | Handling |
| --- | --- |
| Credit voided | Exact mirror; the return waits again |
| Bill voided after a billed return | Refused in words, checked under the lock |
| Bill paid before the credit | Allowed; the credit stays the supplier's credit |
| Credit above cost, or above the bill | Allowed; the rest is the supplier's credit |
| Bill or credit with tax | Refused in words |
| Ordinary bill at another price | Refused, word for word as today |

## 4. Locks (C6)

Credit record; the bills it lowers; the arrivals' clearing rows, ascending; the closed-through row; read again after each.
The return: its stock locks, its own and the arrival's record, order lines, orders and receipt lines in the bill's order,
then the clearing rows. Raced: return with bill, return with bill void, two credits of one return.

## 5. The account and the right

- Role `purchase_price_variance`, account "Price difference" (5100, starter 3, or added by a person). **The ledger writer
  refuses it without the credit's own claim (C7):** its accounts are origin accounts, like the stock accounts, so
  journals, opening entries, posting rules, depreciation, imports and the assistant are refused by the one check.
- **Reconciliation (C5):** clearing = still to be billed less credit expected, two figures, and both explain every line.
- **Right (Q1, C8):** the design's own permission, given by name only (0216): a role that holds every permission does not
  receive it. The approver's text names it. No platform right, role or grant row changes.

## 6. Controls

Another cost than the arrival's; the rest unbillable after a return; more credited than went back; one return credited
twice; cents after a void; a taxed document let through; an ordinary bill difference let through; Price difference
reached by a journal, an opening entry, a posting rule, depreciation; a bill voided under a return.

## 7. Listed

Platform purchasing part B (BC-4). A supplier who bills all 10 after 4 went back unbilled cannot be recorded on one bill.
Freight is not in the posted cost of these arrivals, so a return carries none. Goods leave from where the arrival put them.
Join: CREDIT-PART-1 and MONEY-TO-BANK-1 are wrapped, never replaced; BOOKED-STOCK-1's `stock_movement_complete` needs no change.
