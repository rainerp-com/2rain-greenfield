# BATCH-259 — finished pieces joined onto batch 258

Status: IN PROGRESS (three pieces joined; last gates running)
CI tier: pending full
Branch `packet/BATCH-259` from `origin/packet/BATCH-258` `41284b110`, merged again up to `@@BASE258@@`. Integrator lane: no new feature. Critical: two migrations, 0254 (the daily list, switched off) and 0255 (the exchange of a booked unit), and who may read what items cost. One new right comes with UNIT-EXCHANGE-1 and is given by name only; DAILY-STEP lets the worker login execute nine functions by name, as its review accepted. No other role or grant change. Stops: none.

## Merges, each its own commit
1. COST-HIDDEN-1 `9caf7c93f`. 2. DAILY-STEP `2e40b1989`. 3. UNIT-EXCHANGE-1 `2976baa94`, and once more at its final head `e1192d9a0`. No other piece has a JOIN NOW line.

## Numbers
- **Migrations.** 0254 daily_items (0248 in its lane), 0255 unit_exchange (0248 in its lane). Their controls, tests, comments, the pinned reason and the guarantees note follow the new names.
- **Bodies.** The eight functions 0255 restates were compared by script with their last live body (0099, 0129, 0221, 0224, 0242): only its additions differ, and no migration from 0243 to 0254 restates one. 0254 renames 0245's `standing_work_leased` and restates nothing.
- **Reader.** BOOKING_EXCHANGE_OPERATION 171, as promised (157 in its lane, which DOCGEN_LINE_LINK_SURFACE has). The others have none.
- **Shards.** 265 for 560 files. 265 is DAILY-STEP's three files (180 s); COST-HIDDEN-1 stays in 213 (360 s); UNIT-EXCHANGE-1 in 214, 250, 251, 253 and 230. Two GitHub jobs, 133 and 132. No shard passes the budget (`pack-postgres-shards --check`).
- Tenant tables 325, CLASSIFIED 1710. Next free: migration 0256, shard 266; readers 163 to 170 and 172 to 174 are promised, 175 is free.
- Both schema snapshots were made again on 255 migrations in an en_US.utf8 cluster: they equal the merged files.

## Binding notes, answered
- **COST-HIDDEN-1.** Line 4 of its record is there. Titles of map groups, timeline facts and booking labels read their query without the cost (`#dependentAsRead` in the query gateway): the title of a group is absent, a timeline or booking window that needs a cost is refused. Test and control for the map; the other two go through the same function and have no test of their own. `itemCostFieldIds` stays in `surface-composition.ts`, the wrapper around the whole of `invoke`, `previewWithheldFields` in `serving-gateways.ts`. One get query states an average cost. Nothing joined here adds a cost field, a read to "Inventory value" or a move warning. The X9 digest is 258's. **Listed, not done:** the eight permissions in one read; it is not simple, because each decision has its own binding, ceiling and executor. The five files the notes name are green; `owner-clicks-shared-names` ran to its end.
- **DAILY-STEP.** Off, and nothing here names, starts or offers it (its four "off" tests). EHOSTUNREACH, ENETUNREACH, EAI_AGAIN, ENOTFOUND, 28P01 and 25006 are faults now, and with 28P01 the rest of classes 28 and 3D, as its review asks (test, control). The pools of the run keep alive and give up on a query after 60 s, well inside an item's lease. If the database clock jumps back, a leased item waits until the clock has caught up.
- **UNIT-EXCHANGE-1.** The three steps of its review's F1 are in its lane's test. Every reader of `custody` grants was looked at: those that pair a way out with a way back ask for the leg; the others ask only whether a movement is a unit's, or whether a unit ever left on a booking that is still out. With BILL-AT-CAP-1: exchanged twice before the 28-day price is reached and once after it, one bill of 1,000.00 and two days of 200.00 (test). EARLY-OUT-1, BOOKED-NUMBER-1, GREEN-TAG-1 and SERVICE-DUE-1 are not here; what they need stands in their notes.

## Found at the join
- **One conflict in the rules of a run** (`current-policy.ts`): COST-HIDDEN-1 says on a refusal where a read is held, DAILY-STEP lets a run read a record of no company. Both hold. A run that was not given the cost reads reads an item without its cost (test, control).
- **The exchange opens a transaction of its own**, and DAILY-STEP's list of commits found it. Both halves ask what work with nobody present must answer, and a lost answer to its COMMIT is said as unknown, also when the ROLLBACK after it fails. No run can start an exchange today (it asks for a person's yes), so this has no PostgreSQL test.
- **Two forms of the Builder** changed on both sides. A booked record with stages, stock or amounts can also allow the exchange, and the approver reads the sentence that says stock moves (test).

## Left
- DAILY-STEP, notes N2, N5, N6, N7 and N8 of its review, before any real work is put on it. COST-HIDDEN-1: a copied cost on an owner's own record type, a rule on a cost tried again and again, an assistant's old answer. UNIT-EXCHANGE-1: meters read from bookings need a split by unit; EXCHANGE-STAGE-1.
- For GREEN-TAG-1: `postUnitExchange` takes its connection from the pool; there it must come from `writerConnection`, and the request id must be put back after the second posting.

## Gates (sandbox PostgreSQL 16, Node 22.22.2, the machine's Chromium)
@@GATES@@

## Controls for GitHub: 77 new, 20 re-pointed
- **New.** Every entry of BATCH-259 (3), COST-HIDDEN-1 (10), DAILY-STEP (45), UNIT-EXCHANGE-1 (19).
- **Re-pointed.** The nineteen UNIT-EXCHANGE-1 names in its record, and `bs1-exchange-billed-twice`; `wf1-g1-posting-stock-before-staff-session` is one of them and changed again here. SCHED-3A's entries, whose leased-work question 0254 wraps.
- **Run here, red and restored:** batch-259-cost-in-group-titles, batch-259-run-is-told-costs, batch-259-unreachable-is-refused, cost-hidden-in-reports, wf1-g1-posting-stock-before-staff-session, daily-step-commit-census, daily-step-order, daily-step-off-by-default, daily-step-gateway-carries-the-class.

## Not verified
Full CI and hosted times. The controls not marked as run here. The browser spec suites (`apps/web/test/browser`). `daily-step-faults` on GitHub's image (it changes server settings). What each piece's own record lists.

## For the owner, two sentences each
- **What items cost.** Somebody who may read items but not what they were bought for no longer sees the standard cost, on any page, list, report or file; a line says that it is not shown. No role that the installer gives loses it.
- **Work each evening.** The part that will one day do one small job for each record that is due is in the program, and it is switched off. Nothing changes until you say yes to a first job and its hour.
- **Another unit in the middle of a booking.** When a machine breaks down, one press gives the customer another one: the first comes back into stock, the other goes out, and the booking and its price go on. You allow it in Customize and name who may do it.

## Test it yourself
1. Give an item a standard cost, then sign in as somebody who may read items but not supplier bills: no cost, and one line says so.
2. In the Builder open "Bookings that move stock", tick the exchange, publish, give a role the right. Hand a unit over and press Exchange: read what comes back and what goes out, then confirm.
3. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/unit-exchange.test.ts` (3 minutes).
