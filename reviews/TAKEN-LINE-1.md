Verdict: ACCEPT
9f317ac4a26350e0a1f3f9732ad580f863696ebe

# Round 2: the difference 3b68a810f..9f317ac4a

Read only: I ran no test, control or gate. Both blocking points are repaired, and I found no new wrong quantity, wider right or RULE J fault. What is left is words in the record and tests for the join.

## The points of round 1
| Point | Now | Where |
|---|---|---|
| B1 declined approval | done | `line-stock-hold.ts` 2316 `holdsForSavedLines`, asked at 2413 and again under the locks at 2421 |
| B2 unmarked stage | done | `line-stock-hold.ts` 1270-1283: every way out of the base is back, so nothing is refused here that the base saved |
| 1 partly held without a word | done | `held-in-part.ts`, shown on the record's page to who may read every list it is made of |
| 2 "It stays on the order" | done | `ordered-for.ts` `stillToComeSentence` |
| 3 "what came", removal with a receipt | done | `still-to-come.ts` `removes`; `ordered-for-read.ts` `receipted` |
| 5 lock order | done for copied lines and calculated lines; one rest, below | `module-runtime-interpreter.ts` 1953 `#lockCopiedStock`; `line-stock-hold.ts` 1048 `savedRecordIdentities` |
| 6 reads of all lines | done | `holdSavedLine` reads its one line |
| 4, 7, 8, 9, 10 | named as limits, as asked | the record |
| 11 record | partly: refusals and limits are there; `@@CONTROLS@@` and `@@GATES@@` are still empty | the record |
| two weak controls | done, whole sentences | `TAKEN-LINE-1.expected-red.json` |

## On paper
- **Declined approval that waits.** Shelf 2 straps and 3 bolts. Submit: 2 and 3 held. Declined: 0 and 0. The straps line's own step: still 0 and 0. Approved Start: 2 and 3, and the decline is answered. A line added while it waits holds nothing, and Start holds for it too.
- **Unmarked stage (Paused), 5 held.** Lowered to 3: saved, 3 held, 2 free. Removed: 0 held, 5 free. In Open, which the design marks as holding, the older refusal stands.
- **Two copies at once.** Each takes all its stock in one sorted plan, then its request key, the company, and the records. The second waits at the stock and holds nothing the first needs.
- **A copy beside a Take, a receipt or an added line.** All take the stock first, so one waits there. The copy still locks the company before the headers and only then writes new lines: ADR-0094 point 9 is untouched. What changed between the plan and the locks is refused as a stale preview, as before.
- **Held twice or never let go:** no. A save holds need less taken less held, at most what is free, read under the stock lock. A lowered line gives back the rest; the release moves let go of every reason.
- **Rights:** the new panel needs the record, its lines, item, slips, put-backs and reservations. The copy's early read only locks; it tells nothing.

## Tests and controls
- 476 controls on files changed in this round match exactly once, the four new ones included; every test they name is still there.
- The four new controls would each turn red for their own reason. `copied-lines-lock-late` is a true deadlock, since the company row is locked exclusively.
- No older test was made weaker. The kit case was only moved into a helper and expects the same figure.

## Left, none blocks
1. **Record:** fill in controls and gates, and the status.
2. **One rest of the lock order:** a line added, typed or copied, in an unmarked stage while other lines are held (Paused) still locks its stock after the record, because `savedLineIdentities` plans only for the marked stages. Beside a Take the database can end one; it is retried once. No wrong quantity. One line under Limits.
3. **Older, not this lane's:** goods that arrive for one line, or are put back, while a declined approval waits are held at once (`applyPutBackHold` does not ask `declinePending`). The approved Start then sees a live hold and holds nothing for the other lines. The base does the same. It is the fault of B1 by another door, so repair or name it when 273 is joined.

## Crossings with BATCH-271 (7e3792592) that need a joined test
A trial merge conflicts in `line-stock-hold.ts`, `module-runtime-interpreter.ts`, `ordered-for-read.ts`, `semantic-operation-gateway.ts`, `component-registry.ts`, `surface-runtime.ts` and the generated lists.
- **WAITING-STOCK-1, order in `settleHeldLine`:** `settleArrivedHolds` (not on create), then `holdSavedLine` (not on archive), then `passOn` with what was freed. Tests:
  - An open or paused job goes from 5 to 3: the 2 go to the oldest waiting line, once, and never back to the same line.
  - One change of a record lowers line 1 and raises line 2 of the same item: say which gets the parts, the job itself or the oldest waiting line. `passOn` runs per line, so the first line's parts leave before the second asks.
  - Two jobs are lowered at once and each passes to the other: both are saved.
  - A declined job waits: `passOn` skips it, a save holds nothing, Start holds all; and an arrival for one of its lines (point 3 above).
  - Keep one `declinePending`, and `letGoByPerson` only for archive and place, not for lines.
- **DROP-SHIP-1:** `lineStockPosition` needs `direct` in three places of this lane: `line-stock-out.ts`, `holdSavedLine` and the new `held-in-part.ts`. In `executeMutationOnClient`, `settleHeldLine` must run on create too, then `directOrderMixed`. Tests: a direct line added to an open job holds 0; a delivered direct line is not lowered below what was delivered, and the refusal does not name a put-back that does not exist; at Close the words "What arrives is free stock" are not said of direct goods, and an order line with a confirmed delivery is not offered for removal.
- **MADE-PLAN-1:** no conflict of its own in these files. Test: a job that needs 5 and holds 2 counts as 5 needed once, not 7 and not 3; after "take it off the order" the 2 are missing or not needed, never still on the way.
- **SHOP-STOCK-1:** test the pick list with that partly held job: 5 needed, 2 here, 3 short, and the 2 held are not offered to another job.
- **BILLED-STANDS-1** (also in 271): keep both warnings before a move, and both helpers in the gateway. In `ordered-for-read.ts` keep the `stillToPayOf` import and drop `lineStockMachines`.

---

# Round 1: REVISE at 3b68a810f38a0006c199acdc9ed0321adb48710e

Full review of TAKEN-LINE-1 against base 50bda0f31 (BATCH-270). Read only: I ran no test, control or gate. No design read existed for this lane.

In short: the four scenarios work out right by my own sums, nothing is put back or costed twice, and an order changes only after a person's choice. Two holes in what a save holds or refuses must be repaired first. Both repairs are small.

## Blocking

**B1. After a declined approval, one touched line makes the approved move hold nothing for the others.** `packages/postgres-provider/src/line-stock-hold.ts`, `holdSavedLine` (`holdsNow`), against rule C in `applyLineStockHold` (role `approved`: skipped when the record has any live hold).
- Why: `holdingStates` is worked out without the decline (`lineStockHoldingStates`), so the waiting stage counts as "holds" although the decline let everything go. A line's own step runs in every stage that a move leaves (`lineTransitionGuards`), so also there, and `settleHeldLine` follows it.
- Example: stages Open, Submit (holds), Requested, Start (needs approval), Parts used (takes); as in `approval-composes.test.ts`, plus a step on the line. Line 1 needs 2 straps, line 2 needs 3 bolts; the shelf has 2 and 3.
  - Submit: held 2 and 3. Start is declined: held 0 and 0.
  - Somebody presses "Checked" on line 1, which changes no quantity: now held 2 and 0.
  - Start is approved and pressed: it sees a live hold and stops. Held 2 and 0; the 3 bolts are free to anybody, at the very stage where parts are taken. On the base: 2 and 3. The decline is also never marked as answered.
- Repair: in `holdSavedLine`, hold nothing while `declinePending` is true for the record (asked again under its lock). WAITING-STOCK-1 already does exactly this (`waiting-stock.ts`, "Its approved move holds for it again, all or nothing"). One PostgreSQL case with two lines and one control.

**B2. A new refusal stops line changes that are saved today, and the record does not name it.** `line-stock-hold.ts`, `applyLineStockHold`, role `lines`: the old way out (`orderedOn` is there and the record's stage is not a holding one) is gone; now any line with a hold that a move placed is refused.
- Example, the lane's own test design: Draft, Open (holds), Paused; "Skip ahead" from Draft to Paused; lines editable in Open and Paused. Paused is no holding stage, because one way in holds nothing. A job is opened with 5 held and then paused.
  - Base: the line lowered to 3 is saved, 3 stay held, 2 are free. Removed: 0 held.
  - Now: "Parts are held for this record. Release the hold before changing the lines." The only action out of Paused is Finish, which ends the job, so the line cannot be corrected at all.
- RULE J: where the design does not say whether the stage holds, nothing changes. The lane's test covers only a part added in Paused, not one changed there.
- Repair: keep the base's way out beside the new one: go on when no move placed a hold for this line, OR when `orderedOn` is there and `lineStockRecordHolds` is false. `settleArrivedHolds` then trims the hold as before. Test: 5 to 3, and remove, in Paused.

## Smaller points (none blocks alone)

1. A type that holds but whose lines cannot be ordered for: opening refuses when the shelf is short ("Only 2 ... Nothing was held"), but a line of 5 added later is saved with 2 held and no word. Its page has no table of what is held. The brief asks for the same rule or a figure on the page. Add a notice after the save, or name it as a limit in the record.
2. The sentence above the choice says "It stays on the order", and the choice below it offers "Take it off the order". Say "Unless you take it off, it stays on the order" where the choice is offered.
3. "What came" is what came less what went back (`cameOnOrderLineSql`). Ordered 5, 3 came, 3 went back: the page offers "line 1 is removed" for a line with a posted receipt. Ordered 5, 3 came, 1 went back: "goes from 5 to 2, what came". It is the person's ordinary right, but the words are wrong. Say "what is here of it", and do not offer removal where a receipt stands.
4. The question does not say when the order line is already billed. Paid ahead, 5 at 12.00 = 60.00 and 0 received: "removed" while a bill of 60.00 stands, unless the order's own guard refuses. Name it, or test that the guard refuses.
5. Lock order. The stock locks are planned before the record's lock on the main path, but not for lines copied from a list, nor for lines without a hold that a changed record calculates again. Two copies with the same items in another order, or a copy beside a receipt for the same job, can deadlock. The write is retried once, so this costs about a second and seldom an error. Plan those stocks too, or at least sort them.
6. Reads. For each saved line `holdSavedLine` reads all lines of the record to find one (`readLines`, then `find`). A list of 200 lines copied into a job reads about 200 x 200 rows. Read the one line (`lineIds`) and the label. Not measured by the lane.
7. The place of a job is changed while nothing is held (0 free at the old place, 5 at the new): nothing is held until each line is saved again. Name it as a limit.
8. Archiving the whole job with parts out is still not refused; only the line is. That was so before. Name it as a limit.
9. The refusal tells the number out and the slip's name to anybody who may edit the line, also without the right to read slips. `LINE_STOCK_SLIP_WAITING` does the same today, and no cost or free stock is told. Acceptable; write it down.
10. Whoever may not read orders, receipts and returns reads "Whether something is still on order ... is not shown to you" at every Close, also where nothing was ever ordered. Honest, and it leaks nothing, but it is noise.
11. The record still says Status: DESIGN. It has no gates, no control results and no list of refusals new to live work: lowering or removing below what is out, another item, another record. Lowering an order after delivery and putting back afterwards was an ordinary order of steps; it must now be the other way round.

## The four scenarios, by my own sums
- **REPAIR S30: right.** 5 needed, 5 out: 1, 0, another item or another record are refused, naming 5 and the button. 4 put back: 1 out, 4 held again; 0.5 refused, 1 saved, held 0, the 4 are free. Cost stays that of the 1 part. No part vanishes, none is back twice. With "do not send again" for 2 of 5: 3 out, 3 is allowed.
- **REPAIR S26: right, apart from B1.** 20 free, a line of 2 added: 2 held, 18 free. Beside it 5, then 4, then 19: held 18. Removed: 0 held, 20 free. Beside a booked unit, 5 on hand and 1 booked: 4 held and saved.
- **MAKE 23: right.** 2 of 5 held, another job gets 0; 3 arrive: held 5; taken: 0; put back: 5.
- **REPAIR S35: right.** Ordered 5, came 3: "take it off" leaves 3 ordered and 0 to come; "keep" leaves 5 with 2 to come as free stock. Nothing came: the line goes. 1 arrives between page and yes: nothing is changed and that is said. Confirmed twice: the second finds nothing more to do.
- **Expected results:** three older tests now expect a part held instead of a refusal (`holds-equal-figures`, `holds-without-shipment`), which follows from the brief. `put-back-owed` keeps its figures and lowers the line in the table, since no door does so any more. None was bent to fit a fault. B1 and B2 are simply not tested.

## What I looked for and found in order
- **Doors:** form, import, assistant, a line's own step, a linked step, a calculated line, a followed link and a copied list all pass one check before and after the write. Archive and a move to another record too. A merge of two items does not rewrite lines.
- **Two people:** the last piece at one place goes to one record (stock lock, then a fresh read). A slip cannot be taken beside a change of its line, since both ask for the record's lock. An existing line is locked as before; no new order of line and header.
- **RULE J at Close:** the question rests on the declared release and on where arrivals are held, not on a stage's name or place. Back to Draft and an unmarked Paused do not ask.
- **Rights:** a figure of an order only with every read it is made of; taking off uses the person's own Update or Remove of the order line, in that order's own stages. No new role, grant or migration.
- **Older records:** a line that was below already can be edited and raised. Holds from older put-backs keep the old rule.
- **Real sign-in, company B:** no new door, switch or reader; the pins did not move. The changed behaviour is a repair for every company that holds.
- **Generic:** no industry word in the code; tried on a repair job and on a visit.
- **Numbers:** lot and serial items are not held by a save; the opening move still says so.

## Controls
- All 637 controls on files this lane touched match exactly once.
- The 13 new ones read as genuine. Weak: `saved-line-holds-booked-unit` waits only for the word "free", and the second kill of `parts-out-line-lowered` only for "saved ". Give both a whole sentence.

## For the joining lane
- **DROP-SHIP-1:** `lineStockPosition` now needs `direct`. Add it in `line-stock-out.ts` (`position`) and `holdSavedLine`; both are new calls, so git shows no conflict. A direct line is then `toDeliver` and never held: right. Two sentences become false for it: "Keep it on the order. What arrives is free stock" (after Close it cannot be received at all) and "First press Put back" (it goes back to the supplier). In `executeMutationOnClient` keep `settleHeldLine` for a create too, then `directOrderMixed`.
- **WAITING-STOCK-1:** conflicts in `line-stock-hold.ts` (reasons, `holds`/`live`) and `settleHeldLine`. Order: `settleArrivedHolds` (not on create), then `holdSavedLine`, then `passOn` with what was freed, so a line does not lose to others what it still needs itself. Its `letGoByPerson` leaves holds with the reasons SAVED and RETURNED to a release move, which is right. Its rule for a pending decline is the repair of B1.
- **BILLED-STANDS-1:** conflicts in `previewMoveWarnings` and at the end of the gateway: keep both sentences and both helpers, and let either one open the read.
- **MONEY-ASKS-1:** conflict in `renderConfirmationTransition`: `voidReview?.due` goes where this lane passes `''`, the question about the order in the next place. Cancel must show both.
- **SECTIONS-ONE-BILL-1:** one import conflict in `ordered-for-read.ts`: keep `stillToPayOf`, drop `lineStockMachines`; its only use moved to `ordered-for-end.ts`.
- **SHOP-STOCK-1:** no conflict in the code; a pick list may now meet a job with only a part held.
- **SMALL-GAPS-271, LOOSE-ENDS-271, HIRE-FAULTS-2:** only the shard and producer lists. Regenerate.
