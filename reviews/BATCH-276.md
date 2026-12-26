Verdict: ACCEPT
cbb12a54e291ee01d2c77b03acab14e08123887a
Join review of the fourteen pieces on `packet/BATCH-275` 5c234d349. Only what the join can break; the pieces were not reviewed again. Git texts, by reading; nothing was run. PRICES-HOME-1, MOVE-IN-BOOKS-1 and LOST-UNIT-2 are not in it.

## Blocking
None.

## Checked
1. **Migrations 0335 to 0344.** Every restated function was compared with its last text before it, also with 0327 to 0334: only the piece's own lines differ. `staff_member_closed_part` goes 0334, 0335, 0340, 0341, 0343 and `staff_part_waits` 0332, 0340, 0343; no row is lost, and the worker's lists hold the same. `ledger_mark_copied` (0338) and `inventory_valued_route` (0342) are renamed and wrapped after 0331. New functions: search_path set, PUBLIC revoked, grants only where meant. The schema snapshot holds every last text.
2. **Files that several pieces changed.** Each piece's added lines were looked for on the joined tip; what is missing is a renumbered reader or a line joined by hand. Every new gateway preview has its routing override. Readers 246 to 252 and 246 to 247 stand once. `press-steps.ts` and `arrears.ts` are unchanged against 275.
3. **Money, stock and bookings.**
   - Lots with a last day are for goods followed by batch, made units for goods followed by unit: they do not meet. A finish refused for its cost takes the unit's record back with it, in one transaction.
   - The value of a lot (10 at 3.25 = 32.50) goes through the item cost query, so COST-HOME-1's rule holds there: no amount is shown to who may not read the arrivals.
   - "Ordered" (ORDERED-PARTS-1) counts bills that name the job; CREDIT-LINE-ACCOUNT-1 refuses to credit such a bill line by line. A price credit of that kind cannot reopen an order.
   - An asset line of 1,200.00: its credit is refused by 0338 and its void by 0344, in service and disposed. No door between the two takes the cost off twice.
   - Credit by account and a changed rhythm: what is free again is held by bill line and not by account, so 275's review of charges reads the same. A supplier's credit answers no "bill it again", and 0333 then frees nothing.
   - A customer's own rhythm makes a new plan object, so CHARGE-FAST-1's kept plan is never used for it.
   - "Nobody has it", the exchange and its undo read the same bookings under the same locks; the pressing record's own step is let go, its booking is not.
   - `press_touched` asks or answers for the tables of 275 and 276. A job already on a bill, clocked, booked, or with stock or a posting stops the undo whole.
4. **Rights.** Record names now need the company the rights were decided in, and every caller gives it or shows no name. Hidden fields: the new places are listed or refused by default. An action part nobody ruled on is refused for own-work roles.
5. **Older designs.** No bytes change without a new choice. The two byte limits stand in one constant; no other fixed limit of that size was found in the program or in SQL.
6. **Locks.** Undo, followed exchange and finish take keys, allocations, company, series, then rows. The lock on a lot's day is taken in a transaction that posts nothing.
7. **Controls.** 72 new, all in the five areas or guarding them; none is gone, no name is double, and every one finds its text exactly once. None sits in a function that this batch states again later. No trade word in new platform text.

## Tests the join still owes
- **Exchange x rhythm:** a hire under a customer's own rhythm, exchanged with a reason, exchanged back, billed: the same total as without the exchange.
- **Credit by account x rhythm:** a hire bill on two accounts, one line credited whole and billed again after the rhythm changed: each account to the cent.
- **Undo x ordered parts:** a press that made an order for a job, undone: "Ordered cost" goes back to what it was.
- **Undo x two buttons told apart by a choice (RECORD-FOLLOWS-2):** undoing the delivery leaves the collection. The record says "read, not run"; reading agrees.
- **Finish of a unit x arrival type rolled back:** the undo of the finish is refused or done whole; the unit's record and the stock never differ.
- **Write off after an exchange:** the unit that came back is written off, then an exchange back to it is tried.
- Older controls that follow their text into 0335 to 0344 and were only pointed at it: the money, booking and rights ones run red once on this tree.

## Filed
- **A ruling to name:** "New credit note" is a ready form that the real sign-in admits already. With CREDIT-LINE-ACCOUNT-1 it can also write a credit line by line for a supplier's bill, and for an invoice whose lines choose their account. It adds no new word to the change, so no closed row catches it. No amount is wrong; the orchestrator either names the ruling or adds the row.
- The accepted 0333 lets a hand-made request answer "bill it again" for a supplier's credit too; the page never sends it. A refusal there would make the rule one.
- A lot's value that is withheld reads "not known", where the item page says that the cost is not shown to this person.
- The 7,667,712 byte limit was measured on batch 274: measure the densest design once more when all seventeen pieces are in.
- For the three to come: `staff_member_closed_part`, `staff_part_waits` and `booking_fulfil` start from 0343, `booking_move_open` from 0341, `ledger_mark_copied` is wrapped and not stated again. LOST-UNIT-2's added line on the pressed record must stop START-UNDO-1's undo. Any new table that names a record needs its answer in `press-undo-tables`.
