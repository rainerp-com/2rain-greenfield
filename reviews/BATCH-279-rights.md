Verdict: ACCEPT
221f1dad79cc133ac86013374cd25237ddb530a1

BATCH-279, the join of seven accepted pieces: rights, database and the merge itself. Read by git only; nothing was run. The branch head moved while I read, to 4a7e8cd9d2. That adds three records and the entry of one control (`lu1b-undo-forgets-the-rent-alone`), and no product file. I stayed on the SHA above.

## Blocking points
None.

## Notes checked

### Migrations and database
- **Numbers: done.** 0356 to 0362 follow 0355 without a gap. They are only added; no file of main, 277 or 278 is edited.
- **`staff_member_closed_part`: done, tested.** All ten texts from 0347 to 0362 compared one after the other: each only adds rows. The last one (0362) holds the rows of 277 (`billPrice`, `via`, `savedRecords`, `byKind`) and of every piece (`moments`, `stopOf`, `booking`, `calendarCount`, `whenThen` twice, `condition`, `moveLines`, `linesFollow`, `itemLater`, `rules`). `staff-review-kinds.test.ts:295` compares the last SQL text with the list in the code, row by row.
- **`staff_part_waits`: done, tested.** The last text holds `byKind`, `moments`, `condition`, `moveLines` and `rules`; `onNoForm` in `staff-review-kinds.ts` holds the same.
- **Other functions stated again: done.** Booking functions in 0356, time functions in 0359, `docgen_raised_over` in 0360: each starts from the latest text, and no branch is lost. The old body of `docgen_raised_over` lives on as `docgen_raised_ended`, which the new one calls. `back_at` in 0357 now ends with the charge, as ruled.
- **Grants: done.** `time_running_for_records` is dropped and made again, and its revoke and grant are repeated. Every new SECURITY DEFINER function has a search_path, the trusted tenant and environment, a revoke from PUBLIC and a grant to the runtime.

### Rights and sign-in
- **New parts closed in the real sign-in: done.** `declareClockStart` is among the kinds that wait for their own review. Writing the dates of a work plan is served in the local demo only (`apps/api/src/composition-root.ts:413`). The new door `bookingPlaces` is a read.
- **A role held to its own lines, and a line move: protection there, test missing.** The move presses the line's own edit (`semantic-operation-gateway.ts:5448`), and that edit asks who made the line (`module-runtime-interpreter.ts:12659`). Only values worked out again are passed over. See Filed 1.
- **Agreed total and line move: done, tested.** `still` in `lines-moved.ts` names the total only to somebody who may read that type of line; anybody else gets the neutral sentence. Test: `batch-279-stage-totals`.
- **Agreed total and lowering, putting back or choosing an item: done, tested** in `batch-279-total-holds-lines`. The refusal names no line and no amount.
- **Starting values: done.** The read that asks for the name only is used only where the definition is given, so choosing an item opens no price to a person without the right.
- **Undo of a list: done.** The records and draft lines it touches are locked first, drafts are named only where they may be read, and a collection that stands refuses the undo.

### Reader numbers
- **Unique in each family: done.** Operations 262 to 267, pages 258 and 259, queries 256. All are in `reader-rungs.ts`, and each is asked for where its part is declared. The work plan's page reader is 248: see Filed 2.
- **Old definitions unchanged: done.** In `company-rule-pins.json` the base and the definition keep their hashes; only the wording hashes changed.

### Generated files
- **`staff-kind-fields.json`, `part-pairs.json`: done.** They hold every field and pair of all seven pieces and of 278; one refusal sentence changed on purpose in STAGE-BILLS-1.
- **Schema snapshot: done.** The last text of each of the 132 functions whose last statement is in 0348 or later stands in it, word for word.
- **Shards: done.** 786 without a gap. Each of the 1,321 database test files has one tag, and each shard stands once in `ci.yml`. The fourth job `postgres-d` is among the jobs the final gate waits for. The unit lists and the reachability list name every unit test.

### What the merge could have lost
- **Product files: done.** Every line each piece added or removed was compared with the joined tree. The differences are only wanted join edits.
- **Tests: done.** No test file, test name or check of any piece is gone; nothing is skipped or weakened.
- **Controls: done.** No entry of a piece or of 278 is lost. The one older entry that is gone (`batch-262-bill-taken-as-step`) was taken out by STAGE-BILLS-1 with its reason. All 8,200 entries find their text exactly once, and those on functions of this batch point at the live text.

## Filed (no round)
1. **Test owed:** a role that changes only its own lines moves a colleague's line: refused, nothing moved; its own line goes. The head of `batch-279-lines-move-follow.test.ts` says this is covered, but the file has no such case. The protection itself stands.
2. **Page reader 248 of the work plan** (`resource-timeline.ts:26`) lies below 257, which 278 already reads. A server on 278 would therefore not refuse such a plan by its number. It still refuses it ("Malformed resource timeline"), because its schema takes no unknown key, so nothing is misread. Cure: the next free page number, 260.
3. Comments in `document-posting-engines.ts` still say "below rung 256" for readers that are now 265 and 267.
4. There is no record `docs/execution/packets/BATCH-279.md` at this SHA.
