# PICK-LIST-1 — One pick list for the day over every kind of record the company chooses, by place and item

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/52060747394
Branch `packet/PICK-LIST-1` from `packet/BATCH-276` at `cbb12a54e`. Stock (read only), one migration (`0351_pick_list_sources.sql`). No new role, permission, ledger role, account, tax rule, change kind or reader rung. No question for the owner, no STOP.

## Existed and is reused
- **The page "Pick list"** (SHOP-STOCK-1): closed by the word `pickList` (0277), added by the owner for one company, one record type at a time. For a company that chooses nothing below it stays as it was, with one more link for the owner.
- **What a line needs:** `readLinesOf`, `slipLinesOf`, `lineStockPosition`, now in one function for both lists (`neededLines`). **Held and free:** `heldForLines`, `freeOnShelves`, `booked-stock-read`. **Whose turn:** the moment a line was made (`waitingSince`, WAITING-STOCK-1). **Which lot first:** `onHand` with LOT-EXPIRY-1's order. **A box of 12:** `unitFactors`. No new sum of what is needed or held.

## What a person sees
1. **Said once, by the owner:** Customize, "What the pick list is made of": a record type, the stages in which its open lines are picked, by which of its dates, and which link says where a unit it books is kept. It counts at once, for that company alone. No stage is guessed; one the design marks as cancelled is not offered; one where Take is not offered yet is marked, on the form and at the line.
2. **The list:** all chosen types together, from a day to a day, one place or all, by place and then item.

| Monday, North | Needed | There | Short | For |
|---|---|---|---|---|
| FILTER | 7 EA | 5 | 2 | Order 101 takes 4; Order 100b takes 1 of 3 |
| BELT | 2 EA | 10 | 0 | Order 101 takes 2 |

3. The line that was made first is served first, whatever its name or day, as holds go. What is held for a line is its own. A part that was taken is not needed again; a slip that is prepared and not confirmed still lies on the shelf and is listed with the lot it names. A lot chosen by hand goes before the turn, as far as it can still be taken; one that ended, is kept for something else or is gone says so and is served to nobody. Otherwise the first lot to end, then the one that came first; a lot past its day is not there.
4. 2 boxes of 12 count as 24, by the company's own conversion. Without one the line stands apart as "Not known".
5. Hires: the booked unit at the place it is kept, and its accessories, on the same list. **What has no known place stands on every shop's list**, under "No place known": a line without a place; a unit whose place is empty, with its name and its hire; a unit of a kind with two links to a place, until the owner picks one, with the reason. A unit the reader may not open is "Chosen, you may not see which", with no name, number, kind or place.
6. **Never a part as the whole.** Who may open only their own records, may not read a chosen type, or may not see stock reads one sentence and no list. The same when a chosen stage or date is gone from the design. Records without a day, or with an earlier one, that still need something are counted in words.
7. It says when it was made, and all of it is read out of one moment. It has no costs, writes nothing and holds nothing.
8. **Stock typed in late.** SHOP-STOCK-1 wrote the sentence, but the page where a person confirms an adjustment still showed only `INVENTORY_BACKDATE_LIMIT_EXCEEDED`. Now it says the last day possible, and a stock count today. The limit is unchanged.

## Doors and functions
- 0351 (0345 in the lane): table `platform.pick_list_sources` (append-only, no grant), `platform.pick_list_sources_on` for a person who works in the company, `platform.pick_list_source_set` for the owner seat. Both ask `stock_part_open('pickList')`. No older function is stated again, so `staff_member_closed_part` keeps its last text, and the real sign-in stays closed until `pickList` is opened by name.
- `pick-sheet.ts` (sharing out, pure), `pick-sheet-read.ts`, `daily-stock.ts`, `surface-composition.ts`; a link on both Customize pages. No lock is taken: ADR-0094 point 9 is not touched.

## Trades shown
A distributor with orders and kits to build (`pick-sheet`), a hire and repair firm (`owner-clicks-pick-list`), orders entered in boxes (`pick-sheet-units`).

## Review
- Round 1, REVISE at `397b9bacc`, one point. **B1:** a booked unit without a readable place vanished and the page said "Nothing is to be taken". Cured as ruled, in `pick-sheet-booked`; that test was written with the cure and not run against the older code, its two controls go red. All seven "Build in" points are done: "ea" keeps Take's warning, the lot chosen by hand, the marked stages, hires read 50 at a time (71 on one day are all there), one snapshot, a second company with its own choice, records and stock and a person who works only there, and the three missing tests.
- Round 2, REVISE at `6c980d24b`, one point. **B2:** a chosen lot that had expired or gone was served first, so the older job was called short beside good stock. Red first with the review's figures (NEW 4, OLD 3): Job 1 takes 4, Job 2 takes 0 of 3.
- Round 3, **ACCEPT at `239832c34`**. No code after it.

## For the join (batch 277; the review's points 1 to 6 are binding there, its lane does them)
- 0345 is taken: renumber, with the tests and the controls that name the file; make the schema picture again.
- KIND-COUNT-1: `unitsOut` takes a booking by kind for one chosen unit. Wanted: "2 small pump, not chosen yet", known by the role's Hold; and what is asked by kind is not free for a line.
- LOST-UNIT-2: a later hire of a lost unit must read "the booked one is lost, choose another", never the unit at its old place, and never nothing.
- Nothing conflicts there and no present test turns red: the review names the tests to add.

## Controls (`test/evidence/PICK-LIST-1.expected-red.json`), 7
Each run red for its declared reason and restored in a worktree of its own, on `6c980d24b` (the last three again on `239832c34`): `pl1-choice-by-a-colleague`, `pl1-choice-of-another-company`, `pl1-choice-told-to-a-stranger`, `pl1-hidden-unit-as-known`, `pl1-own-records-as-all`, `pl1-stock-without-the-right`, `pl1-unit-without-place-vanishes`.
SHOP-STOCK-1's `ss1-unit-out-still-listed` follows its line and was run red and restored again. Every other older control still names live text; none was deleted.

## Gates (Node 22.22.2, sandbox PostgreSQL 16, Chromium)
- PostgreSQL, this packet, on `239832c34`, 0 failed: `pick-sheet` 15 (500 open lines of 50 items followed by lot on one page in 0.5 s), `pick-sheet-booked` 6, `pick-sheet-units` 1, `owner-clicks-pick-list` 5 (clicked in a browser).
- PostgreSQL, neighbours, 0 failed: on `239832c34` `shop-stock-pick` 13, `-pick-units` 2; on `6c980d24b`, before the cure of B2, which touches only this list: `shop-stock-expiry` 9, `owner-clicks-shop-stock` 6, `booked-number` 17, `application-grants` 4, `engine-grants-explicit` 6, `tenant-isolation` 2, `staff-open-kinds` 1; `migrations` 10 and the schema check on a `C.utf8` cluster, as BATCH-276 made the picture. `waiting-stock` 10 before round 1's cure.
- `standing-authority` 14 of 15. **For the joining lane:** the one red is `line_cost_places.principal_id` (0334), which has no guard against a robot; it is red on the base commit too.
- Architecture, all 47 files, 8 red: `dependency-boundaries` 3 and `repository-hygiene` 1 want a real Docker; `test-lock-observability` 4, the same 4 on the base commit (two of them: `test:unit:core:3` starts databases but takes the shared lock).
- Unit, compiler, integration and agent on `239832c34`: 552 files, 8,150 passed, 3 skipped, 0 failed. `record-import-task` was red in the long run because this record was not committed yet, and is green on the clean tree; `language-conformance-ledger` (24) ran alone for want of memory. Not run: `compile-perf` and the performance files.
- Types, production types, ESLint and Prettier on touched files, boundaries, `regen-shared --check`, `expected-red validate` (7,902): clean.

## Filed
- Who chose a list loses "only the ticked records" of the older page. A type with "most per slip" shows what one press takes, as the older page does.
- One list reads at most 5,000 open records of a type and 2,000 lines, and says so; of records of other days it asks at most 500 what they booked, and says how many it did not.
- The second company's order and stock were moved to it in the test's database, not entered there. Most rights are taken away at the query gateway, not by a role made in Customize.
- From the review, left as they are: a refusal names the record type; a new stage waits for the owner's tick and nothing says so; a lot that a slip of a record outside the list names is still offered; two comments stand before `withPickChoice`; units the owner leaves off are not mentioned on the list; the younger of two slips that name one lot reads "not here any more"; the choice between two links is tested at the gateway, not clicked, and no test shows the single snapshot.
- The link on the signed-in Customize page has no test of its own; the one on the local page is clicked.

## Not verified
The full CI and hosted runners; the performance suite; the other owner-click journeys.

## Test it yourself
1. As the installer: `staff open-kinds --ruling "my yes, today" pickList`. Open "Pick list" and add it to the company.
2. Customize, "What the pick list is made of": tick a stage, choose a date, "Put them on the list".
3. "Back to the pick list": choose a day and a place, then "Page to print".
4. Enter a stock adjustment dated ten days ago and confirm it: the page says the last day possible.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "PICK-LIST-1", "base": "cbb12a54e291ee01d2c77b03acab14e08123887a", "head": "239832c34d1dddab8f439d90dfea73463cfed54c", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/app-server.ts", "apps/web/src/component-registry.ts", "apps/web/src/customize-screen.ts", "apps/web/src/daily-stock.ts", "apps/web/src/surface-composition.ts", "apps/web/src/surface-runtime.ts", "db/migrations/0345_pick_list_sources.sql", "db/schema.snapshot.json", "package.json", "packages/canonical-model/src/pick-sheet.ts", "packages/postgres-provider/src/booking-owner-usage.ts", "packages/postgres-provider/src/daily-stock-screens.ts", "packages/postgres-provider/src/pick-list-read.ts", "packages/postgres-provider/src/pick-sheet-read.ts", "packages/postgres-provider/src/waiting-stock.ts", "scripts/run-matrix.sh", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/architecture/tenant-completeness.manifest.json", "test/evidence/PICK-LIST-1.expected-red.json", "test/evidence/SHOP-STOCK-1.expected-red.json", "test/helpers/booked-number-world.ts", "test/helpers/daily-stock-world.ts", "test/helpers/reachability-producers.ts", "test/postgres/owner-clicks-pick-list.test.ts", "test/postgres/pick-sheet-booked.test.ts", "test/postgres/pick-sheet-units.test.ts", "test/postgres/pick-sheet.test.ts", "test/unit/learn-tour.test.ts", "test/unit/merge-points-at.test.ts", "test/unit/pick-sheet.test.ts"], "symbols": []}
```
