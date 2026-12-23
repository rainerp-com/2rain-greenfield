# BATCH-258 — finished pieces joined onto batch 257

Status: IN PROGRESS (joins under way; gates run after each piece)
CI tier: pending full
Branch `packet/BATCH-258` from `origin/packet/BATCH-257` `e6a60db35`, merged again at `0a19fed0e` and `4738d0495`. Integrator lane: no new feature. Critical: migrations 0248 to 0251 (goods sent back, the price difference account, the supplier's credit). No role or grant changes; two permissions come with SUPPLIER-CREDIT-1 and are given by name only. Stops: none.

## Merges, each its own commit
1. SUPPLIER-CREDIT-1 `4dded635f` (taken first: BOOKED-STAGES-1's last commit was not there yet).
2. RATE-START-1 `48c013864` (alone: EARLY-OUT-1 is in review). 3. BOOKED-STAGES-1 `3dcb67898`.

## Numbers
- **Migrations.** SUPPLIER-CREDIT-1: 0248 supplier_return_books, 0249 price_difference_account, 0250 document_send_back, 0251 supplier_credit_goods (0237 to 0240 in its lane). They run after CREDIT-PART-1's 0241, so its wrapper stands inside and this one outside.
- **Bodies.** No migration of batch 255 to 257 restates a function this piece replaces whole. The two both touch, `open_item_post_facts` and `open_item_post_plan`, are wrapped by both and replaced by neither.
- **Readers, each used once.** DOCGEN_LINE_LINK_SURFACE 157, STOCK_SEND_BACK_OPERATION 158, RETURNED_GOODS_OPERATION 159, BILLING_SERVICE_TERM_SURFACE 161 (RATE-START-1), LOCKED_STAGE_OPERATION 160 (BOOKED-STAGES-1).

## Binding notes, answered
- **BOOKED-STAGES-1.** The refusal, the quote and the warning before Cancel work on one connection (`onPoolOfOne`, GENERATE-POOL-1). The invoice of a closed record can be marked as sent (clicked, MARK-SENT-1). The form says that a numbered item moves under the unit's Name; a unit booked through it leaves and returns under that number, and one whose Name is no number is refused (test, LOT-SERIAL-2). A Preview with a contract asks for the document lists alone: ten own record types, 7.3 s before and 1.2 s after, every list of Customize unchanged (compared). No call of `settleSignedTerms` is left.
- **SUPPLIER-CREDIT-1 (a).** Voiding a bill whose goods went back now says that a credit note is the ordinary way, that only taking all of them in again frees the bill, and that a credit already entered is voided first. The test enters the credit and shows that it does not free the bill.
- **(b).** In a company without stock in its books a credit for goods sent back is refused with that reason and names the ordinary credit note (its own refusal in 0251, before "nothing waits").
- **(c).** Without the right to read supplier invoices, one of the reads a cost needs, the question answers nothing on the return, the arrival, the order and the supplier (test, control).
- **LOT-SERIAL-2.** Both sides kept in `document-stock.ts`. A serial billed, sent back, taken in again and sent back once more keeps its number; a lot goes back in parts under its number (tests, control).
- **BOOKED-STOCK-1.** Stock a booking holds does not go back to the supplier; the refusal is the booking's own sentence (test; the design has no bookings, so the test states what they hold).
- **RETURN-PART-2.** One item, a customer's return and a supplier's return: each order owes its own again, never the other's (test). Its guard against going back to an older design is not widened: a return to a supplier has always had lines of its own, so no older design reads one as the whole arrival, and what waits for a credit stays in tables no design changes.
- **RATE-START-1.** The written fence keeps `lineFence(...)` and `quantity`; `explained &&` stays around its `lengths` and `from`; no `withinHeldStaffSession` came back. Its helper of the same name is `rate-remade-world.ts` now. Its refusal says how an invoice is taken back in batch 256's words, that the new bill uses the rule's present prices, and that the earlier rules can be put back. The four reasons of the three-in-one journeys name the hand-over they are counted from.
