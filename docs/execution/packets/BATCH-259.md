# BATCH-259 — finished pieces joined onto batch 258

Status: IN PROGRESS (six pieces joined; last gates running)
CI tier: pending full
Branch `packet/BATCH-259` from `origin/packet/BATCH-258` `41284b110`, merged again up to `ac148fb0c`@@LATER258@@. Integrator lane: no new feature. Critical: migrations 0255 (the daily list, switched off) and 0256 (the clock says that somebody clocked in or out), who may read what items cost, and what an early hand-over is charged. DAILY-STEP lets the worker login execute nine functions by name, as its review accepted. No other role or grant change. Stops: none.

## Merges, each its own commit
1. COST-HIDDEN-1 `9caf7c93f`. 2. DAILY-STEP `2e40b1989`. 3. UNIT-EXCHANGE-1 `e1192d9a0`, joined here first; batch 258 has joined it since, so it belongs to 258 and its numbers there stand. 4. EARLY-OUT-1 `b1640731f`. 5. BLOCK-GAPS-1 `cfdb2affa`. 6. HAPPENED-1 `0782c319c`, whose line came after BLOCK-GAPS-1 was in; it takes UNIT-EXCHANGE-1's place. MERGE-RECORDS-1, BOOKED-NUMBER-1 and RETURN-CREDIT-1 have no JOIN NOW line yet; a later lane goes on from this tip.

## Numbers
- **Migrations.** 0256 time_clock_facts is HAPPENED-1's 0254: `time_apply` compared by script with 0133's body, the only earlier one, two lines more and nothing less. 0255 daily_items (0248 in its lane; 0254 here until 258 took that number). Its controls, tests, comments and the pinned reason follow. It renames 0245's `standing_work_leased` and restates nothing. The eight functions of 0254 (UNIT-EXCHANGE-1) were compared by script with their last live bodies: only its additions differ.
- **Readers.** BILLING_EARLY_START_SURFACE 165 and ENGINE_HAPPENED_TRIGGER 172 (surface family), as promised. **BOOKING_EXCHANGE_OPERATION is 163, as batch 258 has it**, not the 171 of ROUND-254.md: SERVICE-DUE-1 was promised 163 and would clash WITHOUT a conflict. It must take another. **A runtime accepts every rung up to its highest**, so whatever joins after this batch takes rungs above the highest here: surface 172, operation 163, query 22 (SERVICE-DUE-1: operation 164 or higher; 164 to 170 are too low for a surface reader).
- **Shards.** 267 for 565 files: 265 is DAILY-STEP (180 s), 266 and 267 are EARLY-OUT-1 (380 and 170 s), COST-HIDDEN-1 stays in 213 (360 s), HAPPENED-1 in 250 and 257 (475 and 430 s). Two GitHub jobs, 134 and 133. No shard passes the budget.
- Tenant tables 325, CLASSIFIED 1712. Next free: migration 0257, shard 268.
- `db/schema.snapshot.json` was made again on 256 migrations. The sandbox's en_US.utf8 sorts functions of one name otherwise than GitHub's test image, which stands in byte order: two groups were put in that order, nothing else changed; the full replay equals the committed file@@REPLAY@@.

## Binding notes, answered
- **COST-HIDDEN-1.** Line 4 of its record is there. Titles of map groups, timeline facts and booking labels read their query without the cost (`#dependentAsRead` in the query gateway): the title of a group is absent, a timeline or booking window that needs a cost is refused. Test and control for the map; the other two go through the same function and have no test of their own. `itemCostFieldIds` stays in `surface-composition.ts`, the wrapper around the whole of `invoke`, `previewWithheldFields` in `serving-gateways.ts`. One get query states an average cost. Nothing joined here adds a cost field, a read to "Inventory value" or a move warning. The X9 digest is 258's. **Listed, not done:** the eight permissions in one read; it is not simple, because each decision has its own binding, ceiling and executor. The five files the notes name are green; `owner-clicks-shared-names` ran to its end.
- **DAILY-STEP.** Off, and nothing here names, starts or offers it (its four "off" tests). EHOSTUNREACH, ENETUNREACH, EAI_AGAIN, ENOTFOUND, 28P01 and 25006 are faults now, and with 28P01 the rest of classes 28 and 3D, as its review asks (test, control). The pools of the run keep alive and give up on a query after 60 s, well inside an item's lease. If the database clock jumps back, a leased item waits until the clock has caught up.
- **UNIT-EXCHANGE-1.** Every reader of `custody` grants was looked at: those that pair a way out with a way back ask for the leg; the others ask only whether a movement is a unit's, or whether a unit ever left on a booking that is still out. Exchanged twice before the 28-day price is reached and once after it: one bill of 1,000.00 and two days of 200.00 (test).
- **EARLY-OUT-1.** The form keeps `TICKS`, `EXCHANGE` and `EARLY_START_CONTROL`; the test helper keeps `book(booked, late)` and the second unit. Out an hour early, billed, exchanged on day 40, then the first hand-over corrected by two hours: the same amounts and reasons as without the exchange, under both rules (test). Nothing here rewrites the fence. Its controls, those of RATE-START-1 and BILL-AT-CAP-1 were run (below). Listed from its review: N1 (the checkpoint guard has no control of its own), N2 to N6.
- **BLOCK-GAPS-1.** Its test asked for nothing, because these pieces add no change kind and no choice it compares. Read against their records, seven of its answers were no longer the whole truth and are corrected, with their evidence: booking with links, steps, stock, prices, automations and roles; and what items cost, with roles. No pair changed its answer through these. With HAPPENED-1 two did: stock with automations and time with automations work together, each with its limit; cause and counts of the note follow.
- **HAPPENED-1.** The approver of an automation that hears the clock also reads: "Whoever may read what it makes learns that somebody left that record, and when, but not who" (for a clock in: "began work on"; test).
- **The chore, browser jobs.** `install-chromium` asks the cached browser with `ldd` first; only when a library is missing does it install packages, 120 seconds a try, three tries, and the log says which way was taken. No limit was raised, no test left out. Tested with stand-ins (`install-chromium.test.ts`), not on a GitHub runner. It asks for libraries only: the fonts those packages also bring are not asked for, and no test compares pictures.

## Found at the join
- **One conflict in the rules of a run** (`current-policy.ts`): COST-HIDDEN-1 says on a refusal where a read is held, DAILY-STEP lets a run read a record of no company. Both hold. A run that was not given the cost reads reads an item without its cost (test, control).
- **The exchange opens a transaction of its own**, and DAILY-STEP's list of commits found it. Both halves ask what work with nobody present must answer, and a lost answer to its COMMIT is said as unknown, also when the ROLLBACK after it fails. No run can start an exchange today (it asks for a person's yes), so this has no PostgreSQL test.
- **The approver was not told that an exchange moves stock.** For a booked record made with stock and the exchange in one form, the sentence of batch 258 leaves it out; it is said here (`booked-record-draft.ts`, test).
- An older control, `eo9-start-not-kept-with-line`, also stops the new test and declares it.

## Left
- DAILY-STEP, notes N2, N5, N6, N7 and N8 of its review, before any real work is put on it. COST-HIDDEN-1: a copied cost on an owner's own record type, a rule on a cost tried again and again, an assistant's old answer.
- For GREEN-TAG-1: `postUnitExchange` takes its connection from the pool; there it must come from `writerConnection`, and the request id must be put back after the second posting.

## Gates (sandbox PostgreSQL 16, Node 22.22.2, the machine's Chromium)
@@GATES@@

## Controls for GitHub: 86 new, 20 re-pointed
- **New.** Every entry of BATCH-259 (3), BLOCK-GAPS-1 (2), COST-HIDDEN-1 (10), DAILY-STEP (45), EARLY-OUT-1 (21), HAPPENED-1 (5).
- **Re-pointed.** WRITE-FENCE-1: `wf1-g1-posting-stock-before-staff-session`. RATE-START-1: `rs1-other-form-billed-anew`. TIME-CLOCK-1: the 18 that name `0256_time_clock_facts.sql`. Worth a run because the code beside them changed: SCHED-3A (25; 0255 puts a question in front of theirs), UNIT-EXCHANGE-1 (19), RATE-START-1 (11), BILL-AT-CAP-1 (21), `bs1-hours-not-warned`.
- **Run here, red and restored:** @@RUN@@

## Not verified
Full CI and hosted times. The controls not marked as run here. The browser spec suites (`apps/web/test/browser`). `daily-step-faults` on GitHub's image (it changes server settings). What each piece's own record lists.

## For the owner, two sentences each
- **What items cost.** Somebody who may read items but not what they were bought for no longer sees the standard cost, on any page, list, report or file; a line says that it is not shown. No role that the installer gives loses it; a field of your own that copies the cost still shows it.
- **Work each evening.** The part that will one day do one small job for each record that is due is in the program, and it is switched off. Nothing changes until you say yes to a first job and its hour.
- **Picked up before the agreed hour.** A price rule now says what happens then: charge from the agreed start, charge from the hand-over, or ask first. Such a rental is billed while it is still out, instead of only when it is back.
- **Taken, returned, clocked in or out.** An automation can now start when parts are taken for a job or put back, or when somebody clocks in or out. It makes a new record, such as a follow-up, and you read what starts it before you approve.
- **Do the blocks fit together?** Every pair of building blocks now has a written answer: works, refused in words, or not connected yet. A new block cannot be finished without giving its own.

## Test it yourself
1. Give an item a standard cost, then sign in as somebody who may read items but not supplier bills: no cost, and one line says so.
2. Make a price rule with "When it goes out earlier than agreed": "Charge from the hand-over". Agree 09:00, hand over at 08:00 and press Generate charges after the first period: the line says it is charged from 08:00.
3. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/early-out.test.ts` (4 minutes).
