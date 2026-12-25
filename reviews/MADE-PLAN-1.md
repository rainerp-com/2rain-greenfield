Verdict: ACCEPT
86e0d6966a909454b19911d6426eb57de5c0bf10

# Round 3
The difference 569deeafa..86e0d6966 only (14 files). By reading: I ran no test. Both blocking points are done, no new wrong amount or wider right.

## Blocking points of round 2
- **B1 done.** `0305_cost_plan.sql:77` takes only the unit the design names; without one a line counts in the item's own unit, as Take does. The comparison ignores capitals and outer spaces. By my calculation: 10 bolts "ea" x 2.00 = 20.00 planned and taken; 3 filters "Unit 7" x 4.00 = 12.00 planned and taken; difference 0.00. With the unit named, 2 BOX stay "not known" and Take refuses them; 4 " ea" at 1.50 = 6.00. All of these are in `made-plan-yard.test.ts`, with a third trade.
- **B2 done.** The record names the three migrations, the figures, the repairs, the limits and the gates. Measured by the lane with 5,201 lines of one order and 50,000 of others: its page 312 ms; 25 orders 5,103 ms, against 4,578 ms before those lines existed.

## Smaller points of round 2
1. A change of hours: done ("its cost is the same (Welding 8 HR instead of 6 HR)").
2. An empty first plan: done, it says so; 56.25 stays "56.25 more".
3. The speed test now asks the database how it walks the function itself, and `mt-read-by-type` guards it: done.
4. A made item that was merged: done, for the old and the new name, in the plan and in the parts used; new control.

## Tests and controls
None weaker. Of 30 controls each original text stands exactly once in its file (counted); no control of another packet lost its text. Placeholders "?" for the expected message are now real texts. **The record still says "the expected-red controls are being run": their result is not written down, so it must come from the lane or the batch's own controls run.**

## Smaller, not blocking
The plan for made parts still reads the field called "Unit" by its name (`made-plan-read.ts:226`); I should have named this in round 2. Worked: 3 filters on a repair with "Unit 7" in that field: the item stands under "Not planned" with the reason, and no draft is offered. Nothing wrong is ordered and correcting the line helps at once. Where a conversion says 1 BOX = 12, 2 BOX plan 24 while Take, without a named unit, takes 2. Repair: the unit the design names for these lines, else the item's own.

## New for the join of batch 271
- BATCH-271 now holds migrations to 0313 and readers to 231: here 0314, 0315, 0316. WAITING-STOCK-1 brings a reader (227 there) and no migration. If it is joined first it takes 232, and this packet's three become 233, 234, 235.
- `staff_member_closed_part`: its last text is now BATCH-271's `0313_linked_views_closed.sql`. Restate from that one and add only the row `('addDerivedValue','$.**.kind ? (@ == "made")')`; point the controls that name 0306 for this function at the new file.
- Suites 487 to 491 of this packet are taken in the batch, which goes to 500.
- `CLASSIFIED` in `expected-red-live-target.test.ts` is 2135 here and 2167 in the batch: count it again, do not add. Make `schema.snapshot.json` again.
- The other crossings of round 2 (DROP-SHIP-1, SECTIONS-ONE-BILL-1, supply keys) still hold.

---
Round 2, at 569deeafa4f65b7782d449a56165af5888a90cf4, REVISE:


# Round 2
The difference 9b4a90a9d..569deeafa only (46 files). By reading: no test was run, nothing was timed. **All wrong amounts of round 1 are repaired, and I found no new wrong amount, no wider right and no crossing between companies.** Two small things remain. The next reread needs only those lines.

## Blocking points of round 1
1. **Done.** The first plan leads (`0305_cost_plan.sql:149`, `plans->0`). By my calculation: first plan 12 x 2.00 + 4 x 5.00 = 44.00; spent 56.25; difference 12.25 more. Opened again: 12 x 3.00 + 4 x 5.5625 = 36.00 + 22.25 = 58.25, so "14.25 more than the first", and the difference stays 12.25 more. An added part reads "Not planned". Reopening (the undo of opening) removes no plan, and a part put back is taken off the cost.
2. **Done.** Work is kept as `notStocked` (`0305:93`) and stands in no row and no total: 6 h x 40.00 gives 44.00 against 44.00, difference 0.00. Clocked hours are shown beside it only to who may read them (`surface-composition.ts:1592`).
3. **Done.** What the record makes is in neither side (`0305:112` and `:154`): 5 x 80.00 = 400.00 against 400.00. A record that does not say what it makes now leaves nothing out; the NULL is removed. A bought or made sub-part that is taken from stock counts once, as its own item, at its own cost.
4. **Done.** Closed in the worker (`staff-review-kinds.ts`, `kind=made`) and in SQL (`0306_made_total.sql`). `staff_member_closed_part` is 0302's text, its last one on this base, with exactly one row added (compared line by line).
5. **Done by reading; not measured by me, and no figure is written down.** The page and the total ask by the record through a new index; above 50,000 lines, or with another currency, the record opens and the total says why; "left" says the same. The test makes 5,200 + 50,000 lines and only prints its times. No commit, record or CI run of this branch holds them. See smaller point 3.
6. **Half done.** 27 controls; each original text stands exactly once in its file (counted), as do the four of BATCH-266, BATCH-268 and LABOUR-COST-2 that were moved, none weaker. **The record is not finished**, see B2.

## Smaller points of round 1
Merged items on one row: done (2 at 2.00 + 3 at 2.00 = 10.00, used 5 = 10.00, difference 0.00). The reason for another currency: done. Own records only on parts lists: done (`made-plan-read.ts`, asked of every type read). A second trade: done (rental yard, stages without a meaning, a shortcut). RULE J on stages: done, the plan names its draft stage and counts no other unnamed one. **Another unit: done wrongly, see B1.**

## Blocking
**B1. The unit is guessed from a field's name, and the guess can never be put right.** `0305_cost_plan.sql:77` takes the unit the design names, "else the line's own `_unit`" field, and `:96` compares the letters exactly. Any other word means: cost not known, no total.
- The builder's own "take from stock with cost" names no unit (`linked-document-draft.ts:1400`). Take then counts every line in the item's own unit and refuses nothing (`line-stock-draft.ts:360` and `:680`). So line 12 of the migration ("taking it is refused until the line is changed") is not true for such a design, the lane's own yard included.
- Worked: 10 bolts at 2.00, and somebody types "ea" where the item says "EA". Take takes 10 for 20.00. The page says "Not known", the job has no planned total and no difference. A building repairer who writes "Unit 7" in a field called Unit: 3 filters at 4.00 = 12.00 taken, planned "not known".
- The first plan leads for good, so correcting the line and opening again does not help: that job never gets a total. RULE J: the design did not say that this field is a measure, so nothing should change.
- Smallest repair: `unit_col` only from `host->>'unit'`; without one the line counts in the item's own unit, exactly as Take does. Compare without capitals and outer spaces, as `unitCode` does for the plan for made parts. My round-1 repair should have said "the unit the design names".
- Tests: no unit named, "ea" and "Unit 7": 20.00 and 12.00 planned and taken, difference 0.00. Unit named, 2 BOX: not known, and Take refuses. The control `cp-boxes-as-one` moves to the second.

**B2. The record is still the design.** `docs/execution/packets/MADE-PLAN-1.md` was not touched: "Status: IN PROGRESS (design)", "one migration (0304)" (there are three), nothing about the first plan, work left out, the closing in the sign-in, the controls, or the measured times. The ruling asked for the record finished. Write the three times the test prints into it.

## Smaller
1. `cost-plan.ts:149`: welding 6 h, opened again with 8 h: "the plan was the same", and the note keeps 6 h (`:312`). Name the change of hours.
2. A job opened before its parts are known has an empty first plan: planned 0.00, spent 56.25, "56.25 more". That follows the ruling, but say it: "It had no parts when it was opened first."
3. `made-totals-many.test.ts:114` explains a query of its own, not the function the page uses, and `:125` allows three times as long plus a second. A return to the read by type would probably pass. Explain the function's own text, and add one control for it.
4. Look at a made item that was merged before anything was finished: `cost_plan_lines` compares the stored item with what the record makes now. If a merge moves the record's link, the old one stays in the plan. Not verified.

## For the join of batch 271
- Numbers: BATCH-271 holds migrations to 0311 and reader 229; SMALL-GAPS-271 takes 0312, 0313 and 230, 231. Here: 0304, 0305, 0306 become 0314, 0315, 0316 and readers 227, 228, 229 become 232, 233, 234. Ten controls name 0305 or 0306 as their file; `cost-plan.ts` and `record-move-after.ts` name 0305 in words.
- **`staff_member_closed_part`: do not take this packet's text.** The batch's `0305_report_chart_closed.sql` has two rows more (charts) and SMALL-GAPS-271 one more (`saveListView`, `link`). Start from the last text after SMALL-GAPS-271 and add only `('addDerivedValue','$.**.kind ? (@ == "made")')`. Then point the moved controls of BATCH-266 and BATCH-268 at that file.
- DROP-SHIP-1: `line-stock.ts` carries both `costPlan` and `orderedOn.direct`. Joined test: a job line delivered directly is planned once and used once (40.00 and 40.00), not "40.00 less" beside a supplier bill of 40.00.
- SECTIONS-ONE-BILL-1: its `0308_raised_over.sql` calls a raised record cancelled when its stage is Blocked or every action into it cancels. `stagesOfType` here also asks for the form's own Cancel. Use one rule, or a request that was cancelled and made again counts 2.
- `open_item_supplied_by_record` reads the record from the fourth part of the supply key. A lane with a key of another shape disappears from "billed so far".
- `test:postgres:491` is new here: check it against the batch's suite numbers.

---
The review of round 1, at 9b4a90a9d:

Verdict: REVISE
9b4a90a9dfc896b20370fd3b79650e63ce2e955a

Read at 9b4a90a9d against 50bda0f31, the lane's own diff only. Reading only: no test was run, and speed was not measured. The three parts are well built and most amounts are right. Three ordinary uses of "planned against actual" show a wrong difference, the made total is not closed in the real sign-in, and it does not hold for a record or company with many invoice lines.

## Blocking
1. **A job that is opened again gets a new plan at today's prices, and the first one is hidden.** `0305_cost_plan.sql:87-88` keeps another plan at every move into the stage; `:100-101` shows the newest only. In the lane's own design an open job's lines are fixed (`cost-plan.test.ts`, "The lines of an open job are fixed"), so "Reopen", add the forgotten part, "Open" is the normal way to add one.
   - With the test's own figures: opened at 12 P x 2.00 + 4 Q x 5.00 = 44.00; cost so far 56.25; page: "12.25 more". P's standard cost is now 3.00 and Q's average 5.5625. Reopen and open, no line changed: planned 36.00 + 22.25 = 58.25, so the page says "2.00 less". The overspend is gone.
   - A part added this way becomes "planned", so an extra part never shows as extra.
   - If the job took the last Q, there is no average left: Q becomes "Not known" and the plan loses its total.
   - The page only says "opening the record again keeps a new one"; nothing says that an earlier plan existed or what it was.
   - Smallest repair: compare with the first plan kept, and name a later one with its day and total. If the lane wants the newest to lead, show the first plan's day and total beside it. Test: opened, taken, price changed, opened again, one part added.
2. **Work and services on the lines are planned, and can never be used.** `0305:78-86` takes every line with an item. The actual side (`:120-124`) reads stock movements only, and only items kept in stock can move (`line-stock-draft.ts:382`, `line-stock.ts:2029`). Part 1 of this same packet leaves such items out (`made-plan.ts`, `stocked`).
   - Job: 12 P at 2.00, 4 Q at 5.00 and 6 hours of "Welding", an item not kept in stock with a standard cost of 40.00. Planned 284.00; all parts taken as planned, 44.00: "240.00 less". The same page says that hours are in neither figure.
   - Without a standard cost for Welding the plan has no total at all, and the page asks the owner to fill one in, which leads to the wrong 240.00.
   - Smallest repair: keep only items whose inventory policy is "stocked", and name the others under the table as not in the plan. Test both cases.
3. **The item a record makes counts in the plan and not in the actual cost.** `cost_plan_read` leaves the made items (`kinds`) out of parts and bills (`:124`, `:127`), but hands out `kept.lines` whole (`:119`).
   - The case stands in `stock-finish-sources.test.ts:38-68`: a job makes 5 frames from 5 SET at 80.00, two are finished, and the job is reopened with a line "2 FRAME, sold". Plan 400.00 + 160.00 = 560.00; cost so far 400.00: "160.00 less". Nothing was saved.
   - Smallest repair: leave `kinds` out of the plan's lines in the same read. Test it on that story.
4. **Billed so far is not closed in the real sign-in.** It is a new value inside `addDerivedValue` (`source.kind = made`), and that kind is on the list that may be opened (`staff-review-kinds.ts:76`). `STAFF_PARTS_CLOSED` and `staff_member_closed_part` (last text: 0302) have no row for it, so a customer for whom totals are opened gets this one too, without its own review. Only `declareMadePlan` and `declareCostPlan` were closed.
   - `test/helpers/staff-kind-fields.json` is unchanged for this kind and does not know `kind=made` or `entityId`, so by reading "every field of every kind ... has an answer" (`staff-review-kinds.test.ts`) must be red at this commit.
   - Smallest repair: `addDerivedValue: ['kind=made']` under `untilOwnReview`, the same row in SQL restated from 0302, and a test that the sign-in refuses it in the worker and in the database.
5. **Many invoice lines: the record stops opening, and lists become slow.**
   - a. `made-totals-read.ts:227` answers "too many" above 5,000 lines, and `module-runtime-interpreter.ts:21552-21557` turns that into an error of the record's own read. A contract for 100 machines billed weekly has 5,200 lines after a year: its page no longer opens because of one total. The "invoiced" panel says "withheld" in such a case. Repair: leave this one total empty with a sentence; the record opens.
   - b. Each total calls `open_item_supplied_by_key_prefix` with only the record TYPE as prefix (`storedInvoiceLinesSql`, `record-invoiced-read.ts:94`). The function (0280:233-257) then works out the credits of every invoice line that type ever had in the company, and all but one record's are thrown away. The panel does this once on a record page. A total is put on the list too by default (`TOTAL_PLACES`), where it runs for each of up to 25 rows, one after the other: with 20,000 billed lines that is 500,000 lines worked through for one page. Repair: one read for all records of the page, or a prefix that includes the record (`billKeyPrefix` has that shape), and a test with many lines of other records.
6. **The proof is not finished.** There is no expected-red manifest for this packet (`test/evidence` has none), though the brief asks for one control for each claim on money, stock and rights. The record still says "IN PROGRESS (design)" and holds the design only. At least: plan does not move, hidden cost, draft or voided invoice, credit taken off once, another record's invoice, "never twice", each level's own stock, and findings 1 to 4.

## Smaller points
- A line in another unit is planned as if it were the item's own: 2 BOX of an item counted in EA at 2.00 is planned at 4.00 (`0305:83`, the line's unit is not read). Taking it is refused until the line is changed, so no stock is wrong. Treat it as "not known" and name it.
- An item merged into another after the plan was kept: planned stands under the old item and later use under the new one, as "Not planned". The total is right, the rows are not. `stock_cost_items` already knows the merged ones.
- An invoice in another currency empties the total and what is left, with no reason on the page. Say why.
- The plan for made parts reads all parts lists with the module's rights after `previewEligibility`, which does not know "own records only". Orders are safe, because the worklist's own figures refuse such a person first. Parts lists are not asked: ask `previewOwnRecordsOnly` for them.
- Database tests of parts 1 and 2 know one trade (frames); the rental yard's kits stand only in the unit arithmetic. Part 3 has two worlds. Nothing in the code names a trade.

## Checked and right
- Kept in the move's own transaction, by a press and by a step of another press; append-only; no person's right to write it. Records opened before have no plan and are told so. Taken off: shown nowhere, kept in storage.
- Hidden cost: decided in the database with 0261's rule, whole, with no quantity, difference or total left. Parts put back come off; labour is in neither figure; two currencies are never added; a cost not yet in the books gives no total.
- Billed so far: issued and not voided only; 600.00, a credit of 100.00: 500.00, once; credit voided: 600.00. It uses the panel's link and the one reader of credits. Hand-typed records do not count; an archived or cancelled raised record does not; a merged one follows. Without the right to read invoices, their lines or credit notes: withheld, and so is what is left. Own records only on the made type: withheld. A rule cannot read it.
- Plan for made parts: 4 frames of 3, 5 on hand, 2 on the way: 5 missing; each level's stock once; finished goods not twice; both presses share locks, keys and marks; all or none; the company is in every read.
- Migrations: new objects only, no older function restated, row security and grants closed. Company B: two new words in the offers, and nothing on its pages.

## Crossings for the join
- Numbers: migrations 0304 and 0305; readers 227, 228 and 229 (SALES-TAX-T4A and T7A also took 227); `staff_member_closed_part` from its last text.
- SECTIONS-ONE-BILL-1 and BILLED-STANDS-1: `storedInvoiceLinesSql` is now shared by the panel and the totals. Both must find a section's and a moved section's invoice lines through it; joined test: billed so far equals the panel.
- TAKEN-LINE-1 and WAITING-STOCK-1: `line-stock.ts` host key `costPlan`, `module-runtime-interpreter.ts`, `component-registry.ts`.
- SHOP-STOCK-1 and LOOSE-ENDS-271: any new way that stock leaves for a record must reach the "used so far" column.
