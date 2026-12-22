# SUPPLIER-CREDIT: goods go back to the supplier, and the supplier's credit clears them

Packet SUPPLIER-CREDIT-1, 2026-12-22, on `packet/BATCH-254` `badbefd9f`. Extends BILL-CLAIM.md §4.5 (BC-5).
Every statement under 1 was read in the code named; nothing there is an assumption.

## 1. What the code says, and what that corrects in the proposal

1. **The shipped purchasing screens do not touch the ledger.** `goods_receipt_post` in `app.authored.json` carries no
   `stockBinding` (count 0; only test fixtures add one), and the built-in vendor bill, payment and credit are, in the
   words of `payables-capability-executor.ts`, "No ledger". Making them post is BC-4, never built. So on platform
   purchasing there is no payable, no clearing and nothing for a price difference to come from.
2. **Payable and clearing meet only on owner-built documents:** a priced arrival (`documentStock/v5`) opens one
   `stock_clearing_entitlements` row per line; an owner-built bill with `receiptComparison` settles it (0181).
3. **An owner-built arrival has no return.** `document-posting-schema.ts`: every `return` names an `issueOperation`;
   0231's trigger accepts only a return of an `issue`. This is OWNER-PURCHASE-2's gap 1.
4. **A bill always takes all that is open on a receipt line** (0181 `billClaim.partialQuantity`). A line is therefore
   wholly unbilled or wholly billed for what was not sent back earlier; "part of this return is billed" cannot arise.
5. A typed supplier credit (OWNER-PURCHASE-2) posts Dr payable, Cr one chosen expense account. It knows no goods.

Consequence: the clicked proof of the brief (payable 32.00, clearing 0) can only be made on owner-built documents.
Platform purchasing gets part A, in a release that binds its receipts to the books.

## 2. The shared core (one migration)

- Table `stock_clearing_returns`: one row per movement that sends goods back: the receipt movement it came from, its
  entry, quantity, cents, currency, and `billed` (was the line billed at that moment). Append-only, forced RLS, no grant.
- **Cents:** `stock_part_minor(A, Q, back so far, this)` over the receipt line's own frozen cents A and quantity Q.
  The parts add up to A; the last part takes the rest. Never the moving average, never a stated cost.
- **Open to bill** = Q − settled − sent back unbilled, in units and in cents, in the one lock read (0176), the bill's
  review and its commit check (0181). A bill after a return is for what is left, exactly.
- **Entry:** Dr the receipt's *stored* clearing account, Cr the company's stock account, one pair per line.
- **Locks:** the receipt's clearing rows, ascending, before the closed-through row, as bills and reversals already do.
- **Reconciliations** (0180, 0231) learn the new line; a return with no row, or a row with no line, is a difference.
- **Refused in words:** more than is left; a receipt whose own entry is still held; a date in closed books (a return is
  not held for later: nothing has left yet, so the person picks an open date); goods that were partly sold where the
  rest would keep a value without units, or units would be worth less than nothing; a whole reversal after a return.

## 3. Part A: not yet billed, platform purchasing

`goods_receipt_return` may carry the same binding as `goods_receipt_post` (`stockAccounting/v1`, effect `receipt`).
The right stays `goods_receipt_return`, by name only. A return whose release does not bind it stays refused as today.

## 4. Part B: already billed, owner-built documents

| Step | Entry | 10 at 5.00, 4 back, 18.00 credited |
| --- | --- | --- |
| Arrival | Dr stock, Cr clearing | 50.00 |
| Bill | Dr clearing, Cr payable | 50.00 |
| Return (names the arrival line; the bill is found from it) | Dr clearing, Cr stock | 20.00 |
| Credit note (names the return line, quantity, amount) | Dr payable 18.00, Dr Price difference 2.00, Cr clearing 20.00 | |

End: stock 30.00, payable 32.00, Price difference 2.00, clearing 0. A credit above cost credits Price difference.

- **Return:** a new `documentStock` version, effect `sendBack`, naming the arrival's receive operation, with RETURN-PART-1's
  line shape (the line it sends back, a quantity). Offered where the arrival is designed; the assistant gets the same.
- **Credit note:** a third account choice in "New credit note", "The goods sent back"; each line then names one return
  line. It clears `stock_part_minor(return cents, return units, credited before, this)`, so parts add up to the cent.
- **Waiting:** a billed return not fully credited reads "Returned, credit expected: 4 EA, CAD 20.00" on the return, the
  arrival, the order and the supplier, until credited. Ageing and statements change only with the credit.
- **The open bill** is lowered as far as it owes anything, in the same confirmation (CREDIT-PART-1's step, once joined);
  the rest stays the supplier's credit for "Use on a bill" or a refund. Until that join it is used with the existing form.

| Event | Handling |
| --- | --- |
| Credit voided | Exact mirror; the return waits again |
| Return undone | Refused while a credit stands; otherwise receive the goods again as a new arrival |
| Bill voided after a billed return | Refused: "Goods of this bill went back. The supplier's credit note settles it." |
| Bill paid before the credit | Allowed; the credit stays the supplier's credit |
| Books closed | Return and credit each post on their own open date; a closed date is refused |
| Credit above what went back, or twice | Refused under the return's lock; the sentence says what is left |
| Bill or credit with tax | Refused: "This bill has sales tax. Its goods cannot be credited here yet." |
| Ordinary bill at another price | Refused, word for word as today; the role has no path from a bill |

## 5. The account

Role `northstar.ledger:role.purchase_price_variance`, class expense, normal side debit, no control subledger. It is left
out of posting rules, counter roles, credit choices and every bill plan: only the credit of returned goods posts it.
Starter chart version with account "Price difference"; a company that has a chart is offered the one missing account and
confirms it with the existing "add account" operation. No mapped account: "Set up a Price difference account first."

## 6. Questions for the orchestrator (part B waits for 1; 2 and 3 have a default)

1. **Right.** The brief allows no new right. An owner-built "send back" action needs a permission of its own, minted by the
   design as for Take and Put back, held by nobody until the owner names it. It is not a platform right and widens none.
   Reusing "receive" would let every receiver send goods back. Recommended: allow the design's own permission.
2. Platform purchasing part B is listed, not built (it needs BC-4). Default: as said.
3. RETURN-PART-2 edits the same Customize files for customer returns. Default: `sendBack` stays in files of its own.

## 7. Controls

Another cost than the receipt's; a return row left out of what is open to bill; a difference booked anywhere else; more
credited than went back; one return credited twice; a taxed bill let through; an ordinary bill difference let through.
