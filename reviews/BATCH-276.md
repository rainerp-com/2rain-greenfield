Verdict: ACCEPT
eaf393fb83dc70ac8591eafdf53d442df7264507

Second read of the join: PRICES-HOME-1, MOVE-IN-BOOKS-1, LOST-UNIT-2, the ruling (0345) and the merges of BATCH-275 up to e46a474a8, against the ACCEPT at cbb12a54e. By reading only; nothing was run. After 9a9e3d08f only `test/helpers/unit-part-seconds.json` and the record `LOST-UNIT-2.md` changed: tests and record, no code.

## Blocking
None.

## Checked
1. **The two closed-part functions.** `staff_member_closed_part` 0343 → 0345 (`eachAccount`) → 0346 (`placeChanges`) → 0347 (`losses`, and the words of the new steps: `asks`, `right`, `booked`, `onDay`, `addLine`, `whenNothing`, `undoes`, `above`). `staff_part_waits` 0343 → 0345 → 0346 → 0347. Each step only adds rows; every row of 0332, 0334, 0341 and 0343 stands in 0347. The worker's list and `onNoForm` hold the same. `eachAccount` cannot be left out: the change is refused without the word (`open-item-role.ts`), and refused with it where all lines went to one account.
2. **Booking functions.** `booking_fulfil` and `booking_linked_state` start from 0343, `booking_live_answer` too, `booking_owner_corrections` from 0336, `unit_place_counts` from 0346; only lines about a loss are added. `booking_owner_live` is not stated again and reads the one live answer. `booking_apply`, `booking_stock_paired` (0293), `booking_stock_booked` (0254) and `stock_finish_legacy` (0164) start from their true last texts.
3. **Locks.** A loss, an undo, an exchange, a move of place and a sale all take the stock keys first, then diaries, then rows; lines before their record. The change of a place holds the item's keys at both places and asks again under the row. One order differs for lists with followers: see Filed 1.
4. **Undo of a press beside "Report lost".** `madeBySteps` lets only steps that make a record or a slip through, so an action with `addLine`, a loss or a move of the booked one has no press undo, in the form and in the compiler; `batch-276-undo-line` asserts both ways. The undo of a loss is one transaction and refuses an action that did steps it does not know. `PressUndoPlan` and `TakeBackPlan` are apart everywhere.
5. **Money by my own hand; the tests assert each figure.**
   - `lost-beside`: out 3 days ago at 09:00, charged to yesterday's 24:00: 2 days 15 hours, 3 days at 100.00 = 300.00; + 25.00 + 8,800.00 = 9,125.00. Yard, out, second yard: 9/1/10, 9/0/10, 9/1/10. With L-1 lost, 9 pieces stand for 9 units; with the lost one counted it would be 9 for 10 beside 10 loose pieces, and L-3 would be refused: the control is real.
   - `lost-money`: 14 days = 400.00 + 400.00; then 1 day 15 hours = 2 days, 200.00; + 25.00 + 11,300.00 = 11,525.00. 9,400.00 of cost with North, gone after the undo; at the end the same as its twin, the delivery once.
   - `lost-of-several`: 3 × 90.00 = 270.00, 2 × 90.00 = 180.00, 9,400.00 on one bill; the third 4 × 90.00 = 360.00; stock 17/3, then 18/1.
   - `rhythm`: 840.00 + 840.00 + 330.00 and 1,020.00 + 990.00, both 2,010.00; 4500 stays 120.55. `undo-order`: 120.00 + 80.00 + 16.50 = 216.50. `finish-rollback`: (40 × 80.00 + 40 × 40.00) / 80 = 60.00, 78 parts = 4,680.00.
   - The minimums dropped at a loss work on every new path of 275's `quote.ts` (one `floorOf`, also for units added in between).
6. **Numbers.** Migrations 0335 to 0347 once each; operation readers 246 to 255 and page readers 246 and 247 once each. All 78 functions the wave states stand in the schema picture with their last text. New functions: search_path, PUBLIC revoked, grants only to the runtime roles that ask. The merges of 275 change no file under packages, apps or db.
7. **Older controls.** All of them compared by program, not only ten: 7,962 names, none double, each text found exactly once in its file. 58 of the 70 changed since cbb12a54e changed only the file. Twelve compared by hand from 275 to here: same text, same protection (`swap-resource`, `pause-resume`, `correction-age`, `hc1-stock-alone`, `ue1-exchange-without-stock`, `credit-forgets-an-earlier-credit`, `icra-race-guard-lock`, `ss1-yes-used-twice`, `unit-stock-pairing`, `books-unknown-cost`, `clock-fix-credit-waits-in-sql`, `allocation-other-company-resource`). Gone: four about unit parts (275) and `loser-at-the-invoice` (a wording). New ones lie in the five areas.
8. **Hand-merged files.** No line of a piece or of 275 is lost or doubled; what is missing was moved or renamed.

## Tests the join still owes
None before the merge. The older controls in money, stock, bookings and rights run red once on this tree, as the record says.

## Filed
1. A list with followers takes the diary of a linked booking before the coverage of its charges (`record-follows-host.ts`, `lockFollows`); a list without followers the other way round (`step-locks.ts`, `lockStepKeys`). Two different actions on one order that both move a linked booking and generate charges, only one of them with followers, could make PostgreSQL end one of the two at the same moment: it is tried again, never wrong money. Cure: `lockFirst` before the diaries.
2. BATCH-276-older-controls.md says "the text it changes is the same". That holds for all but two of its list: `steward` and `pbs-through-line-closed` have a new text. Eight more older controls outside the list have one too, because the code around them changed: `bc13-touched-under-lock`, `du-stock-locked-late`, `lsl-c5-required`, `pr1-older-runtime-reads-it`, `billing-early-return-rules-only`, `step-actions-refusal-undoes-all`, `priced-lines-default`, `undo-read-before-locks`. I read all ten: each still removes the protection it names. Those of them in money, stock, bookings and rights should run red with the rest.
3. The place of a lost unit cannot be changed while the pieces at its yard match the units there: the page says its stock is still there, which is not the reason.
4. BATCH-276.md point 1 still names 0346 as the last text of both functions; it is 0347.

---

# First read, at cbb12a54e

First verdict: ACCEPT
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
