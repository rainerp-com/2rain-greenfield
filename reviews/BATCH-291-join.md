Verdict: REVISE
08ce06563812636e7ce32e8b1cab20ac4b55de60

One must, one small cure. Everything else of the join holds. Read with git only; nothing was run.

## Must

### 1. A company's own link on Location can switch off the hold of a place
**Place:** `packages/postgres-provider/src/held-stock.ts`, `placesIn` (lines 23 to 33), changed by the join itself in f17519d845. No piece has it and nobody had read it.

LOT-TRACE-1's accepted text looked for the link that ends with `:relation.location_parent`. The join looks for the first link from Location that ends with `_parent`. A company may add an optional link on Location, to a shared record type it built (`linkableSharedBuiltIn`, `packages/customization/src/apply/link.ts`; Location is in `CUSTOMIZABLE_FIRST_PARTY_ENTITY_LOCALS`). Its ID is `relation.custom_location_<label>`. The links are sorted by ID (`packages/compiler/src/storage.ts`, near line 1789), so `custom_location_parent` stands before `location_parent` and `find` takes the wrong one.

**Harm by example:** the yard is on hold, bin A lies in the yard with 5 paint. The company adds a link "Parent" (or "Cost parent") on Location to its own list of cost places. From then on the program follows that link and no longer sees that bin A lies in the yard. The 5 paint leave on a slip, no word is said, and they count as usable in what is free, in whole sets and in what to order. The hold still looks fine on its page. It needs a label that ends in "parent", so it is rare; but it is silent, and it is what a hold is there to stop.

**Cure:** ask for the target as well: `sourceEntityId === place?.entityId && targetEntityId === place?.entityId && relationId.endsWith('_parent')`. A company's link on a built-in type can only go to a type the company built, so only the real one fits. The exact ID, as LOT-TRACE-1 had it, does the same.

**Test:** in a stock-hold test, a company with a link "Parent" on Location to its own shared type; the yard on hold, a bin inside it with goods. The slip from the bin is refused (`INVENTORY_STOCK_HELD`) and what is free there is 0. One control that takes the target out again. A unit test on `placesIn` with both links in the storage target is enough if the database test is dear.

## Shoulds
1. **The owner's list, one line short.** The closed part `stockRelease` is not simply closed: the tick to release may be given as soon as `stockHold` is open, and also while anything is held, even after `stockHold` is closed again (0411, `staff_open_change_kinds`). That is right (or held goods could never be let go), and LOT-TRACE-1's record says it; the table of BATCH-291 should say it too.
2. **Expected need beside a hold is not in the one company.** The test proves buying, hold, clock, steps and the slip together. It has no expected need, and nobody tries to say yes to a run of one's own clock there. By reading I found no hole in either; the record should not be read as if the one-company test proved them.
3. **The next merge needs its own short look.** Batch 290 with 289 in it (ae2ba1fa43) conflicts in 11 files; `staff_part_waits` must again end with STEPS after LOT.

## What was looked at and holds
- **SQL functions stated in full.** Over all migrations: what LOT, REPORT, START and STEPS restate had the same text before as in the piece's own base, except `staff_part_waits`. Its last text is 0407's, plus `stockHold`, `stockRelease` (0411), plus `approvalSteps` (0414, put in by text; it fails aloud if the text is not found). The record's claim is right.
- **Merges.** All twelve merge commits read as the difference from an automatic merge, and every line a piece added under packages, apps and scripts compared by script with the final text. What differs is a rename, a moved helper or a joined condition; no lost line found. Reader numbers 296 to 300 are not taken twice within a family.
- **Controls.** By script: no control of any piece or of batch 290 is gone. Eight had their text moved to the new code and still break the same thing.
- **Database rights.** Snapshot against 9da94bb35d: the three new tables are open to no login; the new grants are exactly those of the record's table (`north_star_runtime`: `stock_hold_may`, `_set`, `_release`, `_form_did`, `workflow_standing`, `workflow_own`, `workflow_approved_roles`, `workflow_run_rows` with one more question; `north_star_module_runtime`: `stock_holds_of`, `stock_hold_check`, `stock_trace_facts`). No other login gained anything.
- **Closed parts.** `stockHold`, `stockRelease`, `approvalSteps`, `declareExpectedNeed`, workflows and with them the clock, and the second side of a report (`sourceId`) stay closed in the real sign-in.
- **Meaning.** Every posting asks the hold at one central place, so sets, own equipment and finished goods of batches 288 and 290 are covered; whole sets use the free figure without held goods. All portions of a list are read in one snapshot. A workflow neither asks for nor gives a yes in steps; a step still refuses the move until all have said yes. Paid and booked are asked once for both sides of a report.
- **RULE ZERO.** The join adds no page, button or engine of its own. `stock-part-ids.ts` names the stock module's own types once and no type of a company.
- **Tests.** No existing time limit raised, no existing test skipped. The changed lists in the architecture tests are additions with a reason.

## Not read
The pieces themselves; the golden pages; the shards in `ci.yml`; the pins and the text of the pictures; the controls beyond the comparison by script; the AppArmor profile. Nothing was run, so "green" is the lane's word.
