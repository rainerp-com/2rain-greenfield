Verdict: ACCEPT
f34d78a2321c485d1ef0cdd3a44f31c762652669

Round 2. Read: the packet's own commits after 77dd066f9, without the merge of batch 254. By reading, plus pure scripts of my own; nothing ran against a database.

## Blocking defects
None.

## Round 1, defect by defect
**1. "No" closed goods that were not owed: closed at the cause.** The return now stores what it really closed: at confirm the smaller of what came back and what was owed; after a lowering of the line it gives up the rest. The page, Take, hold, planning demand and the shipped figure all read that one stored number.
- My own model (each ordered unit is open, filled or forgiven) against the packet's real `planReturnClosing`, `closeReturnedLines`, `settleEditedLine` and `lineStockPosition`, over a stand-in for the database: 100,000 random orders, four seeds, with raise, lower, change item, remove and restore, several slips, discards, drafts confirmed later, whole and part returns mixed, quantities of 0.5, 0.25 and 0.001. Every figure equal. Never owed twice, never lost, never below zero. Another 50,000 orders with one order line split over several slip rows (what LOT-SERIAL-2 will do): equal.
- Two breaks on purpose (no settling; close the whole return as in round 1) both go red in my model.
- Who else edits an order line: every writer in the interpreter ends in `executeMutationOnClient` or `rederiveLine`, and both settle. Restoring a line without a recalculation does not settle and does not need to. No writer missed, also not after a trial merge with BATCH-257.
- The new tests fail without the fix: with the old rule in place `closedByReturn(2 back, 0 owed)` gives 2 instead of 0.

**2. Rolling back turned part returns into whole ones: closed at the cause for a rollback.** 0238 refuses the switch in the database; the service says why before that, and the page shows the reason instead of the button.
- A return confirmed between check and switch: the trigger reads after the pointer row is locked, at READ COMMITTED, so it sees that return. A waiting return refuses too; the way out (discard) is said and tested.
- Not a trap: only that one change stays for good, as ruled. Later changes go live and roll back, because only operations whose `lines` differ are counted.
- Unrelated changes: two plans are read and nothing is counted.
- The check inside `rollback` uses the connection that holds the lock; no second connection.
- Nothing new went wrong. One neighbouring route is still open in principle, see note 1.

## Non-blocking notes
1. **Must be fixed before or with ROLLBACK-DRIFT-1 (it becomes silent and high that day).** `part_returns_unread` starts from the operations of the release that is left. Path: "Lines take stock" goes live WITH part returns; 7 out, 2 back; stock change is rolled back and stands off; then "Lines take stock" goes live again WITHOUT the box. The ids are the same and the rows are still there, the release being left has no return operation, so nothing is counted, and 2 of 7 reads as 7 back and 7 owed. Today the second go-live stops loudly with `CATALOG_DRIFT`, here and on BATCH-257. ROLLBACK-DRIFT-1 removes that stop. Fix: ask by the NEXT release: for every return operation in it, is there a confirmed part return, or a waiting one with lines, that it would not read by the same lines? Test: exactly this path, on the join.
2. The guard compares the whole `lines` object. A later packet that adds any key to `lines` would be refused for every company that has used part returns, with the untrue words "can no longer be rolled back". Compare only entity, relation, original line and quantity, or say it in the ADR/kernel map.
3. Lowering an order line rewrites "Not sent again" on an already confirmed return (revision + 1) without an entry of its own in that return's history; the line's own edit is recorded.
4. A "No" while the order line is removed closes nothing; restored, the line owes those goods again. Consistent, but no sentence says so.
5. "Change the line before billing" is only possible in a step where lines can be edited; the sentence does not say so.
6. The test "drafted before the order changes and confirmed after" has to change the line directly in the table, because every screen refuses that edit while a return waits. The test says so; fine as it is.

## The billing sentences after "No"
- Without BILL-TAKEN-1: true. "Bill lines" bills what is ordered; the sentence shows only for a line with "Not sent again" that is not on a bill yet.
- With BILL-TAKEN-1: `asOrderedButton` accepts only a button that bills the lines themselves, not one that bills what was taken. The sentence disappears exactly where it would be false.

## Designs without the box, older returns
- I compiled the same design on the base a7000a33c and on the tip: catalog and storage are the same bytes, same release root.
- A whole return without lines still brings back all that is out and is owed again; one confirmed or prepared before the upgrade reads the same. In the model too.

## Controls
All 5,096 mutations whose file exists at the tip find their text exactly once. **None found not genuine.** I read all ten of RETURN-PART-2. The four older ones that now point at 0237 changed only their file name; the text they remove is the same. The four on touched code (`stock-back-posted` and the others the record names) I checked only for text and place.
- `lsk-c2-returns-not-subtracted`: genuine again. I ran the mutated function: a returned slip of 4 then reads "4 to put back" instead of "3 taken". The second guard that hid it is gone.
- `put-back-over-out` and `no-closes-what-was-not-owed`: run as functions, wrong answer under the mutation.
- `used-part-returns-rolled-back` switches off only the trigger, not the check before it, so it proves the database guard by itself.
- `order-quietly-closed` moved with its line and still removes the same protection ("Yes" would close too).

## Join notes for BATCH-257 (read at c69b4e2a9)
- **Migrations.** 257 uses up to 0243. 0237 and 0238 here become 0244 and 0245, or the next free. No later migration replaces their functions. Re-point: this packet's two controls on 0237 and 0238, and the four older ones that follow them (`return-part-over-issued`, `return-part-race`, `return-part-slip-line`, `x9-valued-unique`).
- **Reader 147 clashes silently.** `LINE_STOCK_RETURN_CHOICE_OPERATION_READER = 147` merges without a conflict beside `LAYOUT_FILL_SURFACE_READER = 147`. 257 is at 153: take 154 or the next free, by hand. Then check: each reader number and each migration number once.
- **Shards** 221-229 are taken; 257 goes to 252.
- **Text conflicts of a trial merge** (12 files): `ci.yml`, `run-matrix.sh`, `package.json`, `schema.snapshot.json`, `reachability-producers.ts`, `expected-red-live-target.test.ts` (count again), both composition roots, `component-registry.ts`, `surface-runtime.ts` (keep both reads: `bookedStock` and `slipStockPosition`), `linked-document-draft.ts` and `record-additions.ts`.
- **`record-additions.ts`, look closely.** Keep 257's narrower rule for `declareJournalCostObject` (only when it names a relation) AND `|| m.partReturns === true`. Losing either lets a change travel alone that should not, or blocks this box.
- **`linked-document-draft.ts`.** Keep this packet's `partReturns` check. Its `const journal` line is gone on 257's side: keep it only if the merged function still uses it.
- **CUSTOMIZE-OPEN-1.** The merged `lineStockTargets(source, only)` keeps the `partReturns` offer, and `only` is applied before it, which is right. The offers are remembered per exact definition, so ticking the box gives a new definition and new offers. Test on the join: open Customize, add the box, go live, open again: the box is no longer offered; a second company still has it.
- **CREDIT-PART-1: two parts.** At the join only the words: the JOIN mark in `line-position.ts:99` and in `owner-clicks-put-back.test.ts` ("credit the customer separately" may now name the credit step). The filled-in credit draft after a return, together with CREDIT-USED-ELSEWHERE-1, is **a packet of its own**: it is money, needs its own rules (which bill, which price, already credited, credit used elsewhere, void again) and its own review. Until then the page tells a person to credit separately, which is true.
- **BOOKED-STOCK-1.** 0242 restates `stock_movement_complete` as the live body plus one line (`booking_stock_keep`). This packet does not touch that function: no clash. Whoever restates it next keeps that line.
- **LOT-SERIAL-2 (next; join this packet first).** Twelve conflicts, among them `line-stock-draft.ts`, `take-quantities.ts`, `apply/line-stock.ts`, `document-stock.ts` and `document-stock-executor.ts`. The return already takes the number of the movement it undoes; what is missing is that a person sees it:
  - `take-quantities.ts` `offerPutBack` (180-206): the box says "Line 1 · Kit · 1 still out". With five serials on one order line that is five equal labels, and a person puts back the wrong serial. Add the number to `itemOf` and to `SlipStockFigures` (read in `line-stock-position-read.ts`).
  - `line-stock-draft.ts` `returnedLines` query (738-751): select the slip line's number; refuse a serial with another quantity than 1.
  - `line-stock-draft.ts` `draftPutBack` insert (932-957): only if the return row is to show the number; then the return lines need a field, and note 2 applies if it goes into `lines` and not into `roles`.
  - `boxLine` there cuts at `~`: the put-back boxes must keep plain line ids.
  - Test: 5 serials out on one line, S-3 back with "No": S-3 is on hand, the others are not, "Not sent again" 1, owed 0; then a raise by 1 owes 1.
- **BILL-TAKEN-1.** `stock_line_out` counts goods that are out, whatever the answer was: right, no change. "Still to bill" (`docgen-bill.ts` near 804, `changedLineSentence`) is ordered less claimed: it must also subtract the stored closed quantity, else after 7 ordered, 2 back "No", 5 billed it says "2 is still to bill, once it is taken". Read the stored field, do not count returns again. Test it.
- **MERGE-RECORDS-1.** It refuses goods that come back later on a merged part, so it writes no order line's item. The day it does, order line and slip line must change together, else `settleEditedLine` reads "another item" and forgets what was closed. Its stock functions do not include this packet's two.
- **SUPPLIER-CREDIT-1.** Its `sendBack` and `takeBack` use the same `lines` shape; guard 0238 looks only at the effect `return`, so they are neither blocked nor protected. If a design can be rolled back after a used `sendBack`, it needs the same question. It must keep `planReturnClosing` and `closeReturnedLines` around the posting.
- **SCHED-3A, GENERATE-POOL-1.** No shared function; SCHED-3A's 0237 and both packets' shards move.

## Not verified
- Nothing ran on PostgreSQL: the SQL texts, 0238, the two-connection race and the clicked test were read, not run. The rest of the matrix is for hosted CI.
- The record itself says `put-back-unanswered`, `damaged-offered-for-sale` and `return-place-unconfirmed` were not run again after round 1's changes: run them in the batch.
- `staff-stock-planning-part-1` took 540 s against 459 s on the plain base; whether planning is slower is open.
- No person has clicked it.
