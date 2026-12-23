Verdict: ACCEPT
e866af9a8de15212b7d1b17ce962ef93d9ddc60b

MERGE-RECORDS-1, round 4: the join with batch 258. The task named 9a09fa626. While I read, the lane pushed two commits on top, and both were read too:
- 61072ef2e merges batch 258's final tip 60f384c4a (UNIT-EXCHANGE-1, its 0254). The lane's migrations are now **0255_merged_records** and **0256_merged_stock**.
- e866af9a8 changes one unit test and one control's list of kills. No product code.
Read: what the lane wrote since d9446c46d and how its five merges were resolved. Not judged: what 256, 257 and 258 brought.

## Blocking defects
None found. No case was found where stock, a cost, a bill or a credit is lost or doubled in silence.

## 1. Functions stated again, against 60f384c4a
- All 14 replaced functions were compared by script with their last live body, in both directions. Only merge branches are added; no clause is lost.
- `inventory_document_receipt` carries 0254's clause for the exchange. `stock_movement_complete` keeps `booking_stock_keep`. `stock_books_reconcile` keeps `stock_sent_back`. The merge branch stands in the `_v7` bodies behind 0250's wrappers. The rule on movements is 0250's plus `mergeOut` and `mergeIn`.
- The replaced index `inventory_document_terminal_source` is 0221's plus the carry exception; 0254's custody index is untouched.
- Schema snapshot against 258: no new table, column, policy or runtime grant. Five new functions, EXECUTE for `postgres` only.
- I ran `merge-live-bodies` at e866af9a8 in my own folder: 3 of 3 green. With one custody clause taken out of 0256 it goes red.

## 2. What a record can hang on
| What | Answer |
|---|---|
| Lot and serial numbers | Refused in words, either part, also at zero stock, asked again under the lock. Goods coming back are refused if the kept part is numbered later. |
| Part returns, another place back | Moved, at the movement's own place. |
| "Mark as sent" | History; keeps the name it had. |
| Standing permissions | Name no record. |
| Supplier credit still expected | Refused by name on part, return, receipt and bill. Goods taken in again count right. |
| Clocked time | Refused until an issued invoice holds it. Same rule as `docgen-time.ts` (approved stretch, whole seconds). |
| Booked units, their stock, the exchange | Refused while out or held. After an exchange the old unit is free and the new one blocks (test). |
| 28-day billing, price reached early | Refused while time runs; too much billed after the end blocks until credited. |
| Fixed asset still in the books | Refused; was forgotten before this round. |
| Notes on what is owed | I found no table of that name in 258. Every one of its 324 tables has an answer in `merge-points-at`. |

## Non-blocking notes
1. **A cancelled contract blocks its customer (new with BOOKED-STAGES-1, by reading).** A price rule drafted on that form is limited to Contracted and Closed. For a record in Cancelled the charge read answers "stopped", and `record-merge.ts:379` turns every answer that is not a charge into "whether all of it was billed could not be worked out". So a customer or unit with one cancelled quote cannot be merged, and no sentence says what to do (an archived contract is not asked, so archiving it, where that is allowed, would be a way out). The lane's own decision for the other billing buttons is the opposite: a last stage that a button does not accept does not block. It is loud, so it does not stop the join, but rental owners will meet it. Fix: let the cell say "stopped" (as `due` does, `charge-so-far.ts:595`) and count it as finished in a last stage. Test: quote, cancel, merge the customer. Still-open drafts must go on blocking.
2. After a SUPPLIER is merged away, goods can still be sent back on its old receipt. The credit must then name the old, archived supplier (`supplierCredit.supplierDiffers`), so it can be entered only after Restore, and the kept supplier's page does not show it waiting. The preview does not say so. Loud at the credit.
3. "Take in again" on a merged part is refused, but the preview speaks only of sending goods back.
4. A finished job with clocked time nobody will ever bill blocks until it is billed or its rate is zero; a zero found in a rate table still blocks (listed by the lane).
5. Charges are read before the locks, the rest under them (listed by the lane).
6. The packet record is behind its branch: it still says base 18f22d472, "Migrations 0254 and 0255" and "exchanges are not in batch 258".

## 3. The eight new controls
All eight read; each takes away what its claim names, and the test it names asserts that. In the 18 control files the lane touched, all 269 texts occur exactly once at 61072ef2e; e866af9a8 changes no text to be replaced.
- `merge-live-clause-lost` is stopped by a comparison of text, not by a run of the stock books. That is right for its claim.
- Not genuine: none found. No red run was seen by me.
- Older tests the lane changed: additions, counts and shard lines only; none weakened. `golden-renders` was not compared byte by byte.

## 4. Rights
- Merging still needs edit and archive on the type, in that company; stock also needs the stock right and the cost reads of an enabled stock action.
- A blocker the person may not open is counted, not named. The new notice "comes in as K" takes both names through the person's own reads, and the approval list leaves out requests whose values are hidden. What remains visible is the fact that a merge took place.

## Join notes for BATCH-259 (trial merge with 0ee4914d9; d7a7632a7 conflicts in the same seven files)
**Numbers**
- 259 holds `0255_daily_items`. These become **0256_merged_records** and **0257_merged_stock**. Git does not object to two files numbered 0255.
- FREIGHT-COST-1 already stands on this branch as 0257: it becomes 0258. BILL-TAKEN-1, BOOKING-EDGES-1 and GREEN-TAG-1 follow.
- `CLASSIFIED` **1718** (1683 + 8 + 27). Tenant tables 325. No reader is needed.
- Shards: none new. This branch uses up to 264, 259 up to 267; 573 files. Its files stand in 213, 215, 216, 222, 232 to 235, 250 and 257, all well under the longest shard. Run the packer's check once more.
- With the new numbers change: the pattern `MINE` in `merge-live-bodies`, the path in `merge-points-at`, the control files that name 0255 or 0256, the comment in `record-merge-state.ts`. DAILY-STEP's own controls and tests also say 0255 and must NOT be changed with them.

**By hand, seven files:** `ci.yml`, `package.json` (three unit lists) and `reachability-producers.ts` (keep both sides, same order); `expected-red-live-target` (1718); `posting-kernel-guarantees.md` (259's row on booked units, then the merge's row); `inventory-posting-service.ts`; `WRITE-FENCE-1.expected-red.json`.

**`inventory-posting-service.ts`, three places**
1. After `setTrustedIdentity`: first `settleRun = await runWriteCheck(client, context);`, at once, then `leads`, then the locks with the leads. `run-commit-check` demands that order. `wf1-g1` must then name the joined text.
2. The replayed answer: `verifyMergeFacts`, then `await commit()`.
3. The end: archive, `#carryOn`, then `await commit()`. In the catch keep both lines: `noteLostCommit` when the COMMIT was under way, and the rethrow for a joined merge. Any `if (!joined) COMMIT` that stays skips the check for work with nobody present; the census (2 COMMITs in this file) goes red.

**What git merges without a word**
- `run-commit-check` also counts single statements sent to a pool: `record-merge.ts` has one (`approvalPool.query`). Add it to `ALONE` with 1 and `NEEDS_A_PERSON`, or it is red.
- `merge-points-at`: `platform.daily_items` is the one table without an answer. It names a record in `record_id` and is switched off, so it is a gap, not "holds no record". Before real work is put on it: an item that waits for a merged record must end in words.
- EARLY-OUT-1: `upcomingBill` reads the start the review left, so an early hand-over is right once both are joined. But under "charge from the agreed start", a hire that came back before that start answers with a refusal (`refuseReturnedBeforeStart`), and the merge takes it for unknown for ever: the same cure as note 1. Add one test of each.
- COST-HIDDEN-1: the merge shows a stock value only after the cost reads of a stock action, and never the standard cost. Nothing to change.
- BLOCK-GAPS-1: its note says nothing about merging. No conflict.
- Make the schema snapshot again on 257 migrations; do not trust the merged file.

## BOOKING-EDGES-1 (`platform.record_holds`, 0238 in its branch)
- Nothing here asks it: `require_record_archivable` knows bookings only. Two places, both in the function: the `hits` of finished records (match `held_id` and `holder_id`), and the record's own part, for held AND holder.
- Ask only holds that count (`let_go_at IS NULL` and `record_hold_counts`), or a stale row blocks for ever.
- It needs a new rank at the END of `ARRAY['out','booked','clock','link','time','credit']` (the ranks are places in that list), its word in `OpenReason` and `mergeReason`, a guard sentence, and a line in `merge-points-at` (that test is red until then).
- A migration that states `require_record_archivable` again must start from the merge's body, not from 0088.

## Other packets
- BILL-TAKEN-1: a third kind of bill lines does not compile in `unbilledLines` until answered. The clocked-time question reads only `sources[0].entries`; keep that shape or change it here. `open_item_credited_claims` needs an answer.
- FREIGHT-COST-1: restates `stock_ship_relief`, `stock_require_append`, `stock_require_receipt_returnable`, `stock_books_reconcile` and `stock_book_merge` from these bodies. Compare again after the renumbering; its three tables need answers.
- GREEN-TAG-1, SERVICE-DUE-1: open clocks are asked already; due rules and readings need a line each.

## Not verified
- Nothing was run on a database or in a browser; no control was seen red; the lane's last gates and full CI are open.
- The trial merge with 259 was read, not compiled or tested. Notes 1 to 3 and the EARLY-OUT case are by reading.
- Merging away a stock location that still has stock was not looked at again (unchanged since round 3).
