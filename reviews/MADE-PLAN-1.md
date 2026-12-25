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
