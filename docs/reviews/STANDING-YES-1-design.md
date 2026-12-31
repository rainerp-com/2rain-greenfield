# Read of the design of STANDING-YES-1 at b4343bd47d, by a reader who wrote none of it, 31 December 2026

REVISE

The idea is right: one list, one key, only a second kind of answerer. The sentence everything rests on, "The kernel stays as it is" (design line 60), is false. By the design's own rule almost nothing about money or email could go by a standing yes. **May go on now:** slice 1, and slice 2 for `move`, `setField` and `makeRecord`, once musts 5 to 8 are cured. **Must wait:** slices 3 and 4, for musts 1 to 4 and 9 and a ruling.
All paths are at b4343bd47d. 0157:60 means db/migrations/0157_*.sql, line 60. The brief's 0404 is 0441 on this ref.

## MUSTS

**1. The kernel refuses question 1's proposal at the commit.** Five deferred checks want `human_id = coalesce(approving_human_id, the executor if HUMAN)`: ledger 0157:60-75, open items 0183 about 535, stock documents 0293 about 228, older stock 0299 about 808, custody 0108 about 317.
- A robot is AUTOMATION, and 0245:435 refuses any `approving_human_id`. So the right side is empty and every post, stock move and custody event is undone. Bookings write `approvingHumanId` themselves (0053:264, 0254:276) and hit the same guard.
- Cure: the order says "if the kernel must change, STOP and say why". Do that. Smallest change: one shared SQL function "who answers for this invocation", with a third arm: `delegating_principal_id`, only where `delegation_id` is a standing yes with a use written by this transaction. 0245:428-433 already forces that column to be the holder. Exchange it into the five checks and the booking actor, with controls.

**2. The rights questions in SQL refuse the robot too, and the design does not say so.** `ledger_may` (0157:8-31), `stock_route_permitted` (0104:135) and `booking_may` (0352:1538) ask only for memberships of the principal. A robot has none. Only `billing_has_grant` (0291) and `ledger_repeat_may` (0363:76) have an arm for a run.
- Acts also write tables of their own that refuse a robot by name: `stock_cost_additions` 0261:87, `own_equipment_moves` 0406:1273, `document_emails` 0284:136, `open_item_sends` 0245.
- Cure: the same arm (the holder's rights now, cut to list and company) in one shared function, and a list in the design of every person column that opens.

**3. "The robot only where a use of this very transaction stands" cannot be asked where the design asks it.**
- The grant is written by another login on another connection (`approvalPool`) and commits before the act (open-item-capability-executor.ts about 1376, ledger-capability-executor.ts about 1410). It cannot see the use. There are six such functions, not four: also `custody_attest` (0108:99) and `stock_attest_legacy` (0104:186).
- There is a second lock in front. The gateway signs no token for a run (semantic-operation-gateway.ts:2490) and demands one, except for one billing step (2672). Executors refuse without a token and a human (`openItem.approvalRequired`, `ledger.approvalRequired`, `booking.approvalRequired`). ADR-0073:380 says "no approval grant names a robot".
- Cure: admit the robot at the insert only for a live, committed `ask:` lease, and ask for the use at the deferred check of must 1. Use a proof of its own kind (authority, proposal, lease), never a person's token. Amend that ADR sentence by name.

**4. Emails cannot go this way at all.** 0284:266 and 0379:936 refuse unless `principal_id = human_id`; `approved_by` refuses a robot. In the signed-in store an approved email waits for the passkey of the person who approved it, for one hour (0284:351-358, 381-391).
- Cure: strike `emailPaper` and `sendReminder` from slice 3, or design both locks and put the passkey question to the owner in his own terms.

**5. "The act asks a person for nothing" (line 32) empties slices 3 and 4.**
- These all ask something: `moveMoney`, `writeOff`, `turnBack`, `costsWait`, `costsBack`, `becomeEquipment`, `depositReceipts`, `voidDeposit`, `postBankLine`, `matchBankLines`, `depreciateAssets`, `disposeOfAsset`, `emailPaper`, `sendReminder`, `changeLink`, `fillLines`, `copyRecord`. Note c70be8e7ae point 8 forbids the code to fill any of it in.
- What is left: `issueBill`, `takeStock`, `moveGoods`, `makeSlip`, `billLines`, `billTime`, `backToStock`, `reverseRecognized`, `recognizeOverTime`. "Money included" would mean issuing prepared bills.
- Cure: a ruling, then one mark per ask in the catalogue: (a) what the act is about (account, amount, day), which the program may state and the signing fixes or bounds; (b) what only a person can say (reason, acknowledgement, secret). Otherwise strike those rows and tell the owner.

**6. A taken-over page server is not held to the one act.** The "one place" of 0245 was renamed and split by 0255. There `item:` work also has a guard for its one step and one for its one key (`standing_step_guard`, `standing_receipt_guard`). Both fire only for `item:%`. With `ask:` alone, one lease lets it run any other listed operation, or the act twice under other keys.
- Cure: both guards for `ask:`, tied to the proposal's act and `proposal_id`, plus the derived keys of must 9.

**7. `workflow_definition_digest` is not the program.** It hashes `release_id`, `engine_build`, `host_version` and the SDK (0418:38-46), and a row is written for each release (workflow-admission.ts:240). Adding one field to an unrelated type, or our own update, ends every workflow's standing yes in the company.
- Cure: a digest of body, trigger, clock, grants and author only. Whether `executable_digest` is the same across releases I did not check.

**8. The limit can be passed in three ways, and lacks two units.**
- (a) `sum + figure <= most` has no sign rule. A credit of −1,000.00 makes room for 1,000.00 more. Count the size without the sign, and CHECK it is not negative.
- (b) Two yeses for the same asker and act (two owners, or signed again the same day) double the day. 0245's "one live" index is per `schedule_id`, which is empty here. One live yes for (company, asker, act, type); the day's counter hangs on those four, not on the authority.
- (c) Section 5 gives several possible figures for one act. An issued invoice is an open item **and** a journal, whose debit side can also hold cost of sales. Tax in or out is not said. "More documents than the act said" compares with the application's own word. One measure per act in the catalogue, read by SQL from one named table, tax included.
- The terms have no field for a quantity with its unit, nor for receivers. Ruling 2 forbids signing stock or sending without them.

**9. "Whole: yes" hides that some acts cannot finish.** A proposal is done only by a receipt under the act's name or the proposal's key (0394:248); else `workflow.nothingDone`. Engines with derived keys (`moveMoney`, `writeOff`, `becomeEquipment`, `backToStock`) write other keys and names (write-off-step.ts `did`). `yes()` runs only one operation, no engine.
- `issueBill` that also applies a payment is refused inside such a transaction: `if (leg && attempt) return refused()` (open-item-capability-executor.ts about 1428).
- Cure: a table column "whose receipt ends the proposal", and `issueBill` marked "plain issue only".

## THE FOUR ANSWERS

**1. Whose name.** The holder is the right person to name as answerable: they signed the terms and their rights are used. They are never the one who confirmed. An auditor needs who did it, on whose authority, within what limit, and that nobody looked.
- Executor = robot; `delegating_principal_id` = holder (0245 demands it already); `approving_human_id` = empty. The grant gets a column naming the standing yes, so `human_id` there means "answers for it". Not without the kernel change of must 1.
- Wording: "Done by the program “Late fees” by itself, under the standing yes that Maria Chen signed on 12 January 2027: up to 200.00 each, 1,500.00 and 20 a day. This one: 85.00. That day so far: 3, 255.00. Nobody read this one before it was done. Maria Chen answers for the standing yes."
- These places would say today that the holder did it, and must change: 0243:122-152, 0278:80, 0132:174, 0139:178.

**2. Moves with steps.** Yes, right order. `proposalProblem` (workflow-rests.ts) refuses them today too. Tell the owner that hand-over stays a person's press until then.

**3. One lease, one try.** Yes for anything that was tried and refused. But "nothing was begun" (restart, lock wait before `take`) may be leased again, say three times. The key and the locked proposal row make that safe. After a lost lease the list must still say why.

**4. Counters.** One per (company, asker, act, type), not per signature. Show the sum of all yeses on the list and at the signing. A ceiling for the whole company only on the owner's word.

## THE TABLE (25 rows checked)

- **Missing.** Archiving and restoring a record can be prepared by a workflow today (`PROPOSABLE_EFFECTS`), and an app may ask for a new record (0441, `program_ask_open`). They have no catalogue entry, so by section 7 they would stop being preparable. Every kind that is in the catalogue stands in the table.
- **`settle`**: out; the only entry marked "pays". So **nothing that pays is in**: code cannot record a customer's payment on an invoice, pay a supplier's bill, or use a credit. Smallest honest way: `settle` for **one** open document (one party, one currency, one payment, whole or a stated part), as a proposal about that document. It only records; no bank is told. Tell the owner either way.
- **`issueBill`**: its review has columns and rows, no figure of its own. Only `turnBack` and `repeat` give a money figure today, so "its review: the total" does not exist yet for most rows.
- **`writeOff`, `moveMoney`**: each one transaction, amount shown as text. Undone as said, but for a write-off the note must first come off the invoice.
- **`takeStock`, `moveGoods`**: no review of their own outside a list of steps (step-actions.ts:181), so slice 1 is more work there than the table says.
- **`becomeEquipment`, `backToStock`**: one transaction. The way back comes in at cost less wear, not "the other of the two".
- **`depositReceipts`, `voidDeposit`**: a void is refused while the deposit is matched. **`matchBankLines`** posts only when it undoes a posted fee.
- **`moveMoney`, `depositReceipts`, `postBankLine`, `matchBankLines`, `depreciateAssets`, `recognizeOverTime`** are about a company, not a record. The signed type and "do not touch" mean nothing there. `settle` is refused for the very reason ("several records") these pass.
- **Never list.** Nothing allowed needs closing if musts 4 and 5 are cured. `disposeOfAsset` and `allowExpiredLot` are closed without the owner's words, though section 7 says only those change the list. I would keep both closed and tell him.

## SHOULDS

- Say to the owner: "A limit for one does not stop many small ones; only the day's sum does."
- `move` and `makeRecord` with "none" as amount: where the type has money fields, the signing says "No amount is counted here", and that an order or draft can lead to money later.
- A move can also move or make following records (gateway 5106). Each operation must be in the signed list or the act always waits; show them at the signing.
- Name the login that writes "why it waits": a run's transaction without an accepted act may write nothing (request-context.ts:334).
- `claim` is the worker's, `take` the pages': say how the lease gets from one to the other, and that a lease never keeps a person from saying yes.
- Name as changed: `workflow_proposal_rows` and `program_ask_rows` (tell a robot nothing), `program_ask_answerable` (refuses every standing authority).
- First act of a day: insert the counter row, then update; show the limit for one in SQL too.
- A company without a calendar has no day (0394, `workflow_wait_day`): then a person.
- `standing_stops` needs a row that always exists, or there is nothing to lock.
- Say that an email already queued still goes after a stop.
- Not answered from the order: how owners are told when the holder goes (5), what an act sets off and no circles (8), the assistant (11), DOOR-2's two lists, slice 5.
- **Cost without such code: not in the design.** Say that `standing_yes_kept` hangs on `standing_yes_uses`, never on journals or receipts, and that the loop does one indexed look and stops where no yes lives. Then it is next to nothing.

## CHECKED AND FOUND RIGHT

- One key for life: the receipt's primary key is act and key (0010), and the key is `proposal_id`.
- The review can be made inside the transaction: `yes()` does it and compares before the commit. `readByAPerson` (packet/BATCH-296) takes such a review.
- A deferred trigger sees what its transaction wrote (0394:263-274).
- Two at once, or a person at the same moment: the proposal row is locked, the second reads "done". The conditional update of the counter holds under read committed.
- Crash before the commit: nothing stays, counter included. Lease ends during the act: refused at the audit row.
- End, a lost right, seat, account or company: the authority is read again under lock at the audit row (0245:443), so leased work is refused too. An act that holds the lock ends whole. A changed program or act cannot slip in: the release pointer is held.
- A second currency is refused as designed. A taken-over worker can only make things wait.
- Rule zero holds: no type, trade or act is named in the engine.

## NOT CHECKED

- Nothing was run; all of it is read. Lines marked "about" are from the function, not counted again.
- ADR-0081, most of the kernel guarantees page, and the signed decisions (0092) beyond their use here.
- Whether two approval grants for one robot can block each other.
- Whether `depreciateAssets`, `postBankLine` and `recognizeOverTime` really join the open transaction: I suspect yes.
- Rows marked "no" in the table, beyond their catalogue lines.
