# CLOCKS-1 — Two gaps between clocks: a sum that counts a running clock, a day that starts with the first job

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/CLOCKS-1` from `packet/BATCH-276` 0b441ccf4. Critical: hours are billed and costed. Trades: a repair shop (jobs and tasks) and a fabrication shop (works and steps); no trade word in the code. No new role, permission, ledger role, account or tax rule. No question is open.

## What a company can do now
1. **A sum of hours counts a running clock.** 2.25 are written, a clock runs for 30 minutes: the job, its sections, the figures worked out from them (planned less real), the lists, the work plan and the assistant say 2.75, "With a clock still running (0.50 so far). What is billed, paid or booked counts 2.25." The record itself keeps 2.25 in `values`; pages alone show `runningTime[...].with`. So nothing that bills, books, prints, exports or decides had to change.
2. **One moment per page.** The first read of a page's snapshot fixes the instant (`time_read_at`), every later read of it uses the same.
3. **A forgotten clock.** Past the owner's own length (time rules, 1 to 24 hours) a running clock is in no sum; the page asks whether it was forgotten and says who can put it right.
4. **"How a clock starts"** (`declareClockStart`, closed in the real sign-in, off until chosen, takes itself off without a trace), two choices:
   - **The day starts with the first clock on a job**, at the same second, on a new record named after the person and the day; also when an action clocks the person in. While a day runs, or once one was ended that day, none starts. End the day ends the job's clock too, or asks first, as the owner chose. Day 8.50, jobs 7.25, 1.25 between. A day left running past the length is asked about before the next clock on a job.
   - **Named work.** On a job's page a person types what they do; a task with that text is made and the clock runs on it. It has no price, so nothing charges it until somebody gives it one. A type whose price fills itself in, or is worked out with nobody giving one, is refused, also when the formula comes later. Where a button bills hours at a rate kept elsewhere, page and approver read that instead.
5. **Corrected time** (people the owner named). Where the job's clock and the day began or ended together, both move, for whoever may correct both; any other job time outside the day, and a day cut under its jobs, is refused with the reason. Across midnight and on both nights the clocks change the shift stays one.

## Doors and functions
- Migration 0348: `time_apply` and `time_correct` from their last text 0303; `time_running_for_records` from 0312, with two more columns; new `time_read_at`, `time_day_operation`, `time_day_known`, `time_end_job`, `time_day_around`, `time_move_day` (internal) and `platform.time_day_wanted` (runtime login only; the person comes from the request).
- Gateway: `#invokeClockIn` and `#startDay` run each part through its own door with the person's right, in one commit. A refusal leaves nothing.
- `TimeClockOperationBinding`: `named`, `startsWithJob`, `jobAtEnd`. Operation reader 256.
- `/?timeClock=named` (own form, same origin only); End the day posts `jobToo` only after it was asked.

## Decisions
- Who may not add the day's record or start the day cannot clock in on a job either, and is told so: a job clocked without its day would be a silent gap. The approver reads it.
- A clock after the day was ended starts no second day; that time is on no day. Start the day by hand does.
- A removed job entry leaves the day as it is. A time that lies in no day, from before the choice or after an ended day, is corrected as before.
- A figure that counts entries keeps the number of ended ones.

## Where it meets the neighbours
- SHOP-PLAN-2: in `readWorkPlan` only the hours taken off, and their sentence. LINES-MOVE-1: a line with a running clock refuses there; nothing here moves a line. BATCH-277 also claims 0348 and reader 256: the integrator renumbers.
- `company-rule-pins.json` (customer B): release, prompt and approver's text are the same bytes. Three pins are new, both texts printed and compared: an empty offer, the new kind, and the assistant's sentence on what a total does with a running clock.
- `part-pairs.json`: both choices tried beside every other part in both orders; no new refusal.

## Review
Both reads: origin/claude/review-CLOCKS-1. REVISE at 27546b599, one point, repaired, red first. **ACCEPT at 9c6f98df5**; since then only this record.
- **B1, money.** The check looked at starting values only. "Amount = Price x Quantity, an empty price counts as 45.00" would have charged named work 45.00, and so would a step's price worked out from its work. `selfPricedBy` now follows what a value is made of, one into the next: fixed numbers, what an empty field counts as, defaults, starting values, the record it belongs to. In doubt it refuses. Price x empty Quantity has no value and stays allowed. It stands in the compiler's check; the designs are compiled for real in `clocks-fabrication`. For batch 277 the place for links that fill themselves in and for `next` is marked in the code.
- **Filed points done:** 1 (hours billed at a rate kept elsewhere), 3 (a list colours the figure it shows), 4 (no line number twice), 5 (a forgotten clock is no "0.00 still running"), 6 (the note beside a number of entries). 2, 7, 8 and 9 stand under Filed.

## Controls (`test/evidence/CLOCKS-1.expected-red.json`, 5, all run red here and restored)
`clocks-`: billed-keeps-what-ended, named-work-has-no-price, day-moves-by-its-own-right, no-job-without-its-day, day-of-ones-own-clock.
- **Older ones pointed at 0348** (33: `time_apply`, `time_correct`, `time_running_for_records`): in BATCH-263 (1), CLOCK-FIX-1, HAPPENED-1 (1), SMALL-GAPS-271 (1) and TIME-CLOCK-1; their text is found by `validate`, GitHub runs them. Run here, because what they expect changed: `small-gaps-271-running-left-out`, `small-gaps-271-running-rights`, `time-totals-page-call-site`: red and restored. None deleted.

## Tests turned round
"Open clocks are not counted" is gone from pages, approver's text and tests: `line-host`, `line-host-clicks`, `time-totals`, `work-plan`, `three-in-one-line-hours`, `proof2-make-build` ("TODAY WRONG 22" now 2.75, with 2.25 ended).

## Gates
PostgreSQL 16, Node 22.22.2, in the lane; passed/failed. What was red for a reason of ours was repaired and that file run again. After the long runs only tests, one comment and one import changed.
- **PostgreSQL, own files, on the last product code:** `clocks-repair` 8/0 (once by the pages over HTTP, once by an action's step), `clocks-fabrication` 5/0, both again after the review. Before the review, whose repair touches none of them: `clock-corrections` 16/0, `time-clock` 30/0, `staff-open-kinds` 1/0, `proof2-repair-hours` 22/0.
- **Neighbours, before the last small repairs (names, a field key):** `line-host` 12/0, `line-host-clicks` 1/0, `clock-fix-clicks` 1/0, `three-in-one-line-hours` 1/0 (three in a browser), `time-totals` 15/0, `work-plan` 19/0, `time-billing` 12/0, `labour-cost` 10/0, `merge-clocked-time` 5/0, `clock-stages` 7/0, `clock-over` 7/0, `clock-open-work` 3/0, `workflow-happened-clock` 6/0, `proof2-make-build` 19/0, `proof3-long-run` 21/0, `migrations` 10/0.
- **After the review:** `line-host-clicks` 1/0, unit, page and gateway tests of the touched files 502/0, the control `clocks-named-work-has-no-price` red and restored; types, ESLint, Prettier, `regen-shared --check`, `validate`: green.
- **Whole suites, before the review:** unit parts 1 to 7: 6,839 passed, 5 failed, all repaired or run again green (pairs list, button list, reader list; two were ended for lack of memory and pass alone); parts 1 and 5 ran at 44b882754, before the last small repairs, the others after them. Walkthroughs 512/0, compile budget 5/0, compiler 241/0, agent 110/0, integration 482/1 (a word in a comment, cured, 52/0).
- **Architecture** 451/6: four matrix tests need a real Docker, two lease tests a user that is not root: "matrix pre-lock guard sweeps a planted stale PostgreSQL container", "matrix pre-lock guard does not touch a concurrent lane container", "matrix refuses to start when a recent planted container remains after lock acquisition", "matrix lock and legacy-process waits fail busy at their bounded deadline", "the matrix refuses to run when it cannot record its lease", "the wrapper refuses when it cannot record its own lease".
- Types, the real production build, ESLint on changed files, Prettier over the tree, boundaries, app release, language coverage, schema picture (348 migrations), `regen-shared --check`, expected-red `validate` (7,967 entries): green.
- **Not run:** full CI, the other PostgreSQL files, the other browser specs, 31 of the re-pointed controls. No real model was called.

## Test it yourself
1. Customize: Time entries on a job's tasks, a record type "Work day", "Clock the whole day" on it, then "How a clock starts" on both. Approve, make it live.
2. Open a job, type what you do, "Clock in on it": a task without a price is there, the top bar shows the task and your day since the same minute.
3. Half an hour later open the job: its hours count the clock, and beside them stands what is billed.
4. Press End the day: it asks; say yes: both have ended. My time shows the day, the jobs and what lies between.

## For the join
- **With LINK-START-1 (batch 277) three lines are owed in `selfPricedBy`, or named work is charged again:** `starts` also asks each `next` place; a rule whose field is a link of the type also adds that link to `links`; a rule with `suggest: true` is passed over. The four tests stand in the review.
- Ask `clocks > 0` of `time_running_for_records` for "work has begun", never its seconds: a forgotten clock has none.

## Filed
- A number that is no price but fills itself in (estimated hours from the job) is refused with the same words as a price.
- A day longer than the owner's length has to be ended before the next job; there is no "yes, still working".
- Somebody who may correct job time but not days can learn from refusals where the day begins and ends.
- Exports keep the ended hours with no word about a running clock.
- Time clocked after the day was ended stands on no day; the page does not say so beside the entry.
- A record type whose page has no blocks at all shows no "What do you do?" form.
- The clock-in form of a type of lines names it as the owner did, in the plural ("a Tasks").
