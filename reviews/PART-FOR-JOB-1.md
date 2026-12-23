Verdict: REVISE
8373b8eece9a47086211fece972f8abd22f529ef

Round 2. Read: the packet's own commits since e341e0e57, not what came with packet/BATCH-257. Round 1 is kept in PART-FOR-JOB-1.r1.md.
B1, B2 and B4 are closed at the cause. B3 is closed for the example of round 1; its new question gives false figures in two ordinary cases (B5, B6).

## The four defects of round 1
- B1 (hold after a lowered line): closed in general. One UPDATE of the same hold (`lowerHold`), stock locks before the request key, judged again after the write. By reading I tried: lowered, raised, removed, taken in part, ended, reopened, cancelled, two orders, two arrivals. I found no hold that stays behind.
- B2 (rollback strands a hold): closed. The database counts the holds itself when the live design changes, by rollback or by a change, also when the line type is gone. The migration only reads and grants nothing.
- B3 (question before saving): the yes is bound to person, company, line, need, others and quantity, and the write works it out again under the line's lock. No other way in passes figures nobody was shown. But see B5 and B6.
- B4 (what is on the shelf): closed. Wrong item, unit or place is named; booked units are taken off with the bookings' own read.

## Blocking
B5. A line whose item is not kept in stock is told it needs no more. `packages/canonical-model/src/ordered-for.ts:158-168` (`orderedBeyond`).
  Scenario: job line "Welding", item policy non-stocked, needs 3. Nothing is ordered and nothing is here. The buyer orders 3 with the "For" link. Such a line owes nothing from stock, so the need comes in as 0; `covered = others > 0 || needs < needed` reads 0 < 3 as "covered already".
  Result (the packet's real functions, run): the form asks "needs no more. 3 of the 3 on this order would be free stock". The job page says "3 EA still to come, and it needs no more. What comes is free stock". The own form of the line, and the assistant, are refused once with "covered already". All of it is false: nothing covers the line, and this item never becomes stock. A buyer who believes it takes the line off the order, and the job goes without.
  Fix: carry in the facts whether the line is served from stock. If not, do not treat it as covered; count only other orders against what the line needs, and never say "free stock" for it, on the form, the job page or the order page.
  Test: a non-stocked item, needs 3, order 3: no question, no refusal, and the page says it is on order. Then a second order of 3: the question names the first order. No test of the packet uses a non-stocked item.

B6. Several lines of one form for the same record line are counted twice. `packages/postgres-provider/src/ordered-for-read.ts:597-612` adds `comingBeside` (the STORED quantity of this order's other lines) to `before` (the form's NEW quantity of the same lines). Removed lines still count at their stored quantity.
  Scenarios (the loop copied over the packet's real functions, writes simulated), one order PO-9:
  a. Need 3; the stored line of 3 is removed and a new line of 3 added: "3 already coming on PO-9, 3 of the 3 would be free stock". True: nothing is extra.
  b. Need 5; lines 3 + 2 become one line of 5: a false question again.
  c. Need 3; line 1 goes from 1 to 2 and a new line of 2 is added: the form says 3 coming and 2 extra. True: 2 and 1. The person says yes, the first line is saved, then the write refuses the second, because the true figures are not the ones he agreed to. The next Save asks again with the right figures and passes, so nobody is stuck.
  In 20,000 random forms: 1,135 false questions where the order in the end is not above the need, and 5,304 refusals after a yes. No missed question that the write had to catch.
  Fix: work out the others from the form as it will be saved: new quantity for lines on the form, nothing for removed ones, plus stored lines of OTHER orders, in the order the writes run.
  Test: a, b and c through the form; c must save in one go after one yes, with 2 coming and 1 extra.

## Not blocking, but fix with the above
- "Nothing was saved" is not true when the write refuses (`packages/postgres-provider/src/ordered-for-asked.ts:28`). The editor saves in steps, so the order and its earlier lines are saved by then, and the same page adds "1 save operations committed" (`apps/web/src/document-editor.ts:3306`). This is the normal path for a buyer who may not read reservations: one refusal and one press per covered line, and a draft order without lines if he stops. Say "This line was not saved".

## Non-blocking notes
- Rollback refusal is too strict where the older design holds by its own moves: its Cancel and Close would let the hold go. "No page of that design would let them go" is then untrue. A way out exists (take the goods, or end the record).
- Locks: editing the record's header where that recalculates its lines (`rederiveHeaderLines`, `rederiveLine:6901`, `settleHeldLine`) takes the stock locks AFTER the record's row; receipts and slips do it the other way round. PostgreSQL ends one of the two and the server tries once more, so at worst an error, never wrong data. Take the stock locks first here too. The same small gap exists when a hold arrives between the early lock and the write. No other cycle found.
- Speed: `freeOnShelves` runs two reads for each different item and place (40 lines: about 80). "A page of a hundred lines reads no more often than one of two" is untrue for the shelf figure.
- Speed: every write of such a line looks up holds by a text column (`reservation_held_for_line`); I saw no index for it, and the measurement had few reservations. Measure with 100,000.
- Changing only the order line's unit so that it fits, restoring an archived order line, or a workflow's write is not asked. The pages tell the truth afterwards.
- A hold without a reason, left after the hold step is taken off the design, shows "Let go", but the release refuses for want of a reason. Cancel, taking or lowering the line still frees it.
- With a way back from Cancelled, later arrivals are held for a cancelled record. The approval text says so.
- Assistant: the comment "the person read it" holds only when a person approved the plan; a plan that runs by setting can send again by itself.

## Controls
All 22 read: each removes what it claims; none looks false. 853 control entries that point at files this packet changed still find their text exactly once.
Missing: a control for B5 (treat a non-stock line as covered) and one for B6 (count the stored figure beside the new one).

## Join notes for BATCH-260 (257 + 258 + 259)
Numbers
- Migration 0248 goes to the next free number after 259's last (0256 on that branch) and after MERGE-RECORDS-1 (0255, 0256), FREIGHT-COST-1 (0257) and BOOKED-NUMBER-1 (0248) are renumbered. Move the controls `rollback-strands-arrivals` and `rollback-counts-every-hold`, the comments naming 0248, the tests and the snapshot with it.
- Reader 164 is still unique beside 258, 259 and RETURN-CREDIT-1. But 259 already holds 165 and 172: check that a release with this feature is refused by a server without it. Shards: next free after 259.
By hand, text conflicts
- `customization-service.ts` (4 places): keep BOTH new refusal codes, and ask all the rollback questions: part returns WITH its new third argument `entering`, supplier credits, arrived holds. Taking one side drops a protection.
- `booked-stock-read.ts` with BOOKED-NUMBER-1: it rebuilt the same function (`readsOf`, `heldOf`). Keep this packet's `places` and `placesOf` on top of it, so that shelf and item page keep one formula. Its new `reservation_stock_keep` must still let goods be held in the transaction they arrived in, and let a hold be lowered.
- Also: plain-refusals.ts (RETURN-CREDIT-1), surface-runtime.ts (FREIGHT-COST-1), component-registry.ts, record-additions.ts, ai-draft.ts, ai-draft-kinds.ts, app-server.ts, composed-application-runtime.ts, reachability-producers.ts and the test lists.
Merges silently, and is then wrong: SUPPLIER-CREDIT-1 (the kernel merges without a conflict)
1. Goods sent back still count as received. In `ordersOf` (ordered-for-facts.ts) received must be receipts less sent back plus taken in again; `stockSettlementRead` in 258 returns both. Otherwise 3 ordered, 3 in, 1 sent back shows nothing to come, and the job asks to buy it again.
2. Sending back a held part is refused as reserved. The send-back must lower or release that line's hold in the SAME posting: stock locks, then the record's line, as an arrival does. `planLineStockHoldRelief`, `lockLineStockHost` and `lineStockHoldReliefAt` know only the slip's issue today.
3. Taking the goods in again (`takeBack`) must hold them for the line again. `planLineStockArrivals` looks only at `receive`, and must find the original receipt line through the one sent back.
4. Keep this packet's loop over several hold reliefs (`holdReliefs`); 258 still has the single `holdRelief`. Check it also in the joined posting of UNIT-EXCHANGE-1.
  Tests: send back 1 of 3 held; send back all; take 1 in again; two connections, send-back beside a slip for the same line.
MERGE-RECORDS-1
- Its closed list (`merge-points-at`) has to gain `lineStock.host.orderedOn` and the "For" link.
- Merging a part: holds and open order lines name the old item. A live hold must block the merge, or be moved. An open order line for the duplicate no longer fits the job's line, so its arrival is not held. Block it, or follow the merge.
- Merging the record itself: `held_for_record` and `held_for_line` are ids in text columns; test that a live hold and an open order line both block.
BILL-TAKEN-1 with RETURN-CREDIT-1
- An order line that names a job's line, whose bill also names the job as cost object, puts the cost on the job twice: at the bill and at the take. Nothing here stops it; warn or refuse, with a test of 3 at 10.00 = 30.00 once.
FREIGHT-COST-1
- Its later cost follows the take, and this packet stores no cost, so nothing to build. Test once: arrival held, taken on the job, freight added: the job gets its share once.
TOTALS-KEPT-1, ONE-DOOR-1
- Shared lists only. Keep `settleHeldLine` in `rederiveLine` when stored totals are written there.

## Not verified
- I ran no PostgreSQL, browser, typecheck, unit file or control. Locks, races and the migration were judged by reading.
- B5 ran on the packet's real functions, not on the page. B6 ran on a copy of the form's loop over the real functions, with simulated writes.
- Page times are the lane's own figures. Trial merges show text conflicts only; the other packets were read only where they touch this one.
