# BATCH-258 — finished pieces joined onto batch 257

Status: IN PROGRESS (all three pieces joined; last gates running)
CI tier: pending full
Branch `packet/BATCH-258` from `origin/packet/BATCH-257` `e6a60db35`, merged again up to its record BUILT `1c2619665`. Integrator lane: no new feature. Critical: migrations 0248 to 0251 (goods sent back, the price difference account, the supplier's credit). No role or grant changes; two permissions come with SUPPLIER-CREDIT-1 and are given by name only. Stops: none.

## Merges, each its own commit
1. SUPPLIER-CREDIT-1 `4dded635f` (first, because BOOKED-STAGES-1's last commit was not there yet). 2. RATE-START-1 `48c013864` (alone: EARLY-OUT-1 is still in review). 3. BOOKED-STAGES-1 `3dcb67898`. No other piece has a JOIN NOW line.

## Numbers
- **Migrations.** SUPPLIER-CREDIT-1: 0248 supplier_return_books, 0249 price_difference_account, 0250 document_send_back, 0251 supplier_credit_goods (0237 to 0240 in its lane). They run after CREDIT-PART-1's 0241, so its wrapper stands inside and this one outside.
- **Bodies.** No migration of batch 255 to 257 restates a function this piece replaces whole. The two both touch, `open_item_post_facts` and `open_item_post_plan`, are wrapped by both and replaced by neither.
- **Readers, each used once.** DOCGEN_LINE_LINK_SURFACE 157, STOCK_SEND_BACK_OPERATION 158, RETURNED_GOODS_OPERATION 159, BILLING_SERVICE_TERM_SURFACE 161 (RATE-START-1), LOCKED_STAGE_OPERATION 160 (BOOKED-STAGES-1).

- **Shards.** SUPPLIER-CREDIT-1's ten files stand in 205 and 219 to 227 beside older ones; 258 supplier-credit-numbers; 259 rate-start, rate-rule-remade; 260 rate-start-corrections, owner-clicks-contract; 261 booked-stages, -billing; 262 booked-stages-lock, owner-clicks-booked-stages; 263, 264, 265 owner-clicks-contract-deposit, -stock, -money. Next free: migration 0252, reader 162, shard 266.
- Tenant tables 324. The shipped release was compiled again. Both schema snapshots were generated on 251 migrations in an en_US.utf8 cluster; the full replay equals the committed file.

## Binding notes, answered
- **BOOKED-STAGES-1.** The refusal, the quote and the warning before Cancel work on one connection (`onPoolOfOne`, GENERATE-POOL-1). The invoice of a closed record can be marked as sent (clicked, MARK-SENT-1). The form says that a numbered item moves under the unit's Name; a unit booked through it leaves and returns under that number, and one whose Name is no number is refused (test, LOT-SERIAL-2). A Preview with a contract asks for the document lists alone: ten own record types, 7.3 s before and 1.2 s after, every list of Customize unchanged (compared). No call of `settleSignedTerms` is left.
- **SUPPLIER-CREDIT-1 (a).** Voiding a bill whose goods went back now says that a credit note is the ordinary way, that only taking all of them in again frees the bill, and that a credit already entered is voided first. The test enters the credit and shows that it does not free the bill.
- **(b).** In a company without stock in its books a credit for goods sent back is refused with that reason and names the ordinary credit note (its own refusal in 0251, before "nothing waits").
- **(c).** Without the right to read supplier invoices, one of the reads a cost needs, the question answers nothing on the return, the arrival, the order and the supplier (test, control).
- **LOT-SERIAL-2.** Both sides kept in `document-stock.ts`. A serial billed, sent back, taken in again and sent back once more keeps its number; a lot goes back in parts under its number (tests, control).
- **BOOKED-STOCK-1.** Stock a booking holds does not go back to the supplier; the refusal is the booking's own sentence (test; the design has no bookings, so the test states what they hold).
- **RETURN-PART-2.** One item, a customer's return and a supplier's return: each order owes its own again, never the other's (test). Its guard against going back to an older design is not widened: a return to a supplier has always had lines of its own, so no older design reads one as the whole arrival, and what waits for a credit stays in tables no design changes.
- **RATE-START-1.** The written fence keeps `lineFence(...)` and `quantity`; `explained &&` stays around its `lengths` and `from`; no `withinHeldStaffSession` came back. Its helper of the same name is `rate-remade-world.ts` now. Its refusal says how an invoice is taken back in batch 256's words, that the new bill uses the rule's present prices, and that the earlier rules can be put back. The four reasons of the three-in-one journeys name the hand-over they are counted from.

## Found at the join
- **A saved credit for goods sent back could not have been sent for review.** The merged reader took every credit with two links for a credit of invoice lines. It now goes by what the credit declares (SUPPLIER-CREDIT-1's own unit test showed it).
- **Two unit tests are red on batch 257 itself** (`1c2619665`, shown there): `posted-freeze` (RETURN-PART-2's `place` had no class; it is frozen now) and `surface-composition` (LOT-SERIAL-2's `receive_lines_numbers` missing from the expected inputs). Both are cured here and must reach `packet/BATCH-257` or its full run stays red.

## Left
- SUPPLIER-CREDIT-1, notes 3 to 6 and 8 of its review: another credit's amount is shown with two decimals and to whoever sees the summary; two sentences of ADR-0093 and a refusal are a little too wide; a line whose cents were allocated down is refused by the exact bill. RATE-START-1: a corrected AGREED start prices billed time anew under a one-price or month-by-month rule (older; needs an owner in the queue). BOOKED-STAGES-1: BILL-LINES-STAGE-1, STAGE-CORRECTION-1, and a linked move does not say what is lost on the other record.

## Gates (sandbox PostgreSQL 16, Node 22.22.2, the machine's Chromium)
@@GATES@@

## Controls for GitHub: 55 new, 36 re-pointed
- **New.** Every entry of BATCH-258 (2), BOOKED-STAGES-1 (27), RATE-START-1 (11), SUPPLIER-CREDIT-1 (15).
- **Re-pointed.** BILL-CLEARING-RECONCILE-1: reconcile-company-scope, -missing-receipt, -unposted-settlement, -settlement-relief, -held-retirement, -unexplained-line. INV-BOOKS-RECEIVE: books-reconcile-names-cent, -company, -entitlement-amount, -clearing-account. ORDER-SHIPMENT-BOOKS-1: ship-books-movement-role, -zeroed, -specific. X9-RECEIVE-BOOKS-1: receipt-books-reconcile, -expense, -price, -decision, -rights-quantity, -held-mirror, -held-quantity. RENTAL-FORMS-1: rf1-existing-invoice-change-admitted, rf1-unbuilt-booked-record-admitted, rf1-built-in-type-booked. BUILDER-ISSUE-BOOKS-1: document-books-cost, document-books-mirror. SIGNED-MOVE-1: signed-move-terms-unlocked, signed-move-limit-stays. STOCK-BOOKS-CARRY-2: carry-ignores-original-take, carry-ignores-field-shape. One each: pay-existing-visible, line-reference-source, close-in-order-throws-at-once, rc1-weeks-cut-at-month-edge, unit-stock-link-adds-no-option, document-receive-delta, x9-return-scope.
- **Run here, red and restored:** @@RUN@@

## Not verified
Full CI and hosted times. The controls not marked as run here. The browser spec suites (`apps/web/test/browser`). A drafter run with a real model. What each piece's own record lists.

## For the owner, two sentences each
- **Goods back to the supplier.** You send back what you received, billed or not, and the pages show what the supplier still has to credit. The credit clears it, and any difference goes to its own account, "Price difference". This works on receipts and bills made in Customize.
- **The cheapest price from the hand-over.** With several time prices, the whole rental is one stretch from the moment it goes out, so three weeks cost the month price when that is cheaper, however late it left. Rules already live keep pricing each month on its own.
- **One rental record from quote to closed.** A booked record can have a quote, an approval, a contract the customer signs, stock that moves, and stages in which nobody can edit it. Charges are made only once it is contracted, and cancelling says first that nothing more can be billed.

## Test it yourself
1. With the distribution starter: receive and bill 10 at 5.00, send 4 back, enter a credit of 18.00. Price difference shows 2.00.
2. Customize, "New record with a booked period": tick stages. On a Quote, press Generate charges: it says to approve and contract first.
3. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/supplier-credit-numbers.test.ts` (3 minutes).
