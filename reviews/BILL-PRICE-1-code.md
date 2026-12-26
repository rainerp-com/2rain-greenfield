Verdict: ACCEPT
ea0a17b8c0e616086ec4ab76d38c62102a467a4f (packet's own commits after 05d2c1759; base COST-HOME-1)

Read with git only. Nothing was run by me, so test results are the lane's; the figures below are my own, worked through the code.

Nothing blocks on this base. **One warning for the join:** batches 275 and 276 changed functions this packet restates, and joining the text as it stands gives wrong figures. See "At the join".

## My four design points

1. **Two differing lines in one entry: cured.** `stock_finish_lines` (0328:721) no longer joins the bill's facts, so the entry's net counts once. Two parts of 120.00 and +10.00 each: 260.00 into the finished goods, 0.00 left on the job. What belongs to goods the job makes itself is taken off through the new column `gone`; a void carries it with the opposite sign.
2. **Tax and finishing: cured.** `stock_finish_plan` (0328:758) leaves out cost of sales of a bill with its own price difference. Every line of such a bill is a goods line, so no taxed expense line can hide behind it.
3. **Partly billed, then sent back: cured, as ruled.** `stock_receipt_position` (0328:627): 10 in at 12.00, 6 billed at 13.00. 4 go back: 48.00 out, 78.00 on 6, clearing 0.00, no credit awaited. Then 3 billed: 39.00 out, credit due 39.00. 7 at once is refused and says "send back 4, then the rest". With 3 pieces for 10.00 and 1 billed at 4.00: 6.67 goes back, 4.00 stays.
4. **Below zero before a void: cured.** The guard (0328:823) refuses a take dated before the void of a cheaper bill. A dearer bill's void needs no such rule: it leaves a positive rest only.

## Other figures checked

- 5 of 10 gone, bill 13.00: 5.00 stock, 5.00 gone; the other 5 can go back at 65.00 and stock is 0.00.
- Two bills, 6 at 13.00 and 4 at 14.00: stock 134.00; 5 go back at 67.00; neither bill can be voided meanwhile; taken in again, the first void leaves 128.00.
- 3 pieces at 1.00, one gone: +0.02 is 0.01 and 0.01; +1.00 is 0.67 and 0.33; the same downwards. The parts always sum to the difference.
- Two lines, +11.50 and -10.00, on stock of 11.00: 12.50. The dearer line stands first, so the book never dips.
- Another shop, lots and serials change nothing: one pool per item. Counted off and scrapped goods count as gone, without a job.
- Closed month: Issue and Void refused, nothing written. Freight 20.00 and price 10.00 on the same goods: 150.00, and each is taken out by itself.
- "Oldest first" does not exist in these books; moving average is the only method, so there was nothing to check.
- Taxed: 10 at 13.00 with 10% claimed back, 4 returned: credit 57.20, of which 5.20 tax. A part of an arrival stays refused on a taxed bill type.
- An arrival with a standing part bill cannot be made void (0175 asks for any standing settlement).
- Last text: I compared 18 of the 19 restated functions with their latest earlier text on this base; only the intended lines differ. `stock_books_reconcile_additions` was renamed in 0288 and I read it by hand against 0261.
- Rights: a review with costs needs the right to add this cost by name and the read of every arrival; otherwise today's refusal, without a figure. The words for a take or a void name a day and a bill, never a cost.
- Real sign-in: closed in the worker (`staff_member_closed_part` list and the ready form) and in SQL, both with a control.
- Company: every read of facts, claims and movements names the company. Pressed twice: one entry per confirmation, one fact per bill line by key.
- The controls each name a failure of their own; I found none that would fail for another reason.

## Build in (no round)

**At the join with 275 and 276 (needed for right figures):**
- `stock_finish_lines`, `stock_finish_plan` and `platform.stock_cost_review` are restated in 0330 (marks on goods). Put this packet's lines into 0330's text; do not carry over the text from 0288.
- 0330 gives a later cost the shop or department each take named. `bill_price_plan` names only the job, so the shop's result would miss the difference. Group `gone` by `stock_mark` too, as `stock_cost_plan` does there, and let the proof of copied marks accept a bill's entry.
- 0334 `stock_cost_taken_keep` skips every kind but value, quantity and typed, silently. The cost per section would miss the difference: 10.00 on the job, 0.00 in its sections. Let it take `bill`, per line, either sign, from the fact's own `gone` and not from the entry's total.
- `staff_member_closed_part` is restated many times in 275 and 276 (last seen in 0346): add the one row to the latest text.
- Reader number 240 is taken by RECORDS_APART; numbers up to 249 are in use.
- One red test each for the shop's result and the section's cost with a bill at another price.

**In this packet:**
- Lock order (0328:399-404): Issue holds the order and its line, then waits for the item; receiving holds the item, then wants the order (`progress_apply`). With the receipt first and the same order, the two can wait for each other. PostgreSQL ends one; the receipt goes again by itself, the bill shows an error. No wrong money. The race test does not reach it: with the receipt first it issues a bill of another order (`bill-price-races.test.ts`, the loop over `billFirst`). Take the items before `bill_issue_exact_lock`, or test the case and correct the sentence "no two of them wait for each other".
- A cheaper bill after the job's goods are finished: J holds 0.00, the bill would take 10.00 off, and `stock_finish_held_guard` refuses at the confirmation. Safe, but the review promises it first. Refuse in the review, in words for a bill, with a test.
- The record: status, the ruling on what goes back first, the changed list of functions, the gates.

## Filed

- For the owner, with the two refusals already filed (bill dated before its goods; goods back before the bill): the cheaper bill after finishing. Way out today: bill at the received price and a credit note.
- 10 in at 12.00, 5 used, 6 billed at 13.00: stock 63.00 on 5. 4 unbilled go back, 15.00 stays on 1, and that one, billed at 13.00, cannot go back because 2.00 would stay on nothing. Refused in words, as with any return after use at an average.
- A dearer bill after finishing stays in cost of sales on the job, as freight does.
