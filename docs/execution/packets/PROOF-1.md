# PROOF-1 — Does it work on a database, or do we only think so?

Status: BUILT (joined by BATCH-267; its record says what the full CI showed)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51539038018
Branch `packet/PROOF-1`, on `packet/BATCH-263` 044fefa81. Tests and a list only: no product file, migration, reader, permission or dependency changes.

## Start
- **Exists:** three files of scenarios with exact amounts, stock and an undo, which nobody had run.
- **Missing:** the answer whether an owner gets those amounts.
- **Slice:** companies set up by the drafts of Customize's own forms (saved, approved, made live, or compiled as the installed application), records and presses as staff make them, on PostgreSQL. No table is written directly. Two things are held by the test: the clock, and the hours of the time clock.

## Outcome
The scenario list is `docs/execution/packets/PROOF-1-list.md`. What came out:

1. **A job opened again after its bill is never billed twice** (REPAIR S1, untried until now): 182.00, then 68.00, exact in every step, variation and undo that was run. The known fault of a collected charge that is edited or restored does not show.
2. **A deposit used in step with each section** (MAKE 1, untried): the money is right to the cent, but a person types every share, and holds the rest again after each use.
3. **An ordinary clerk cannot write a hire**, open Customers, Items or Locations, or see a customer's name; neither clerk nor technician gets a hand-over or a return of a pump that is stock past its last step.
4. **Wrong today**, each a test named TODAY WRONG that turns red with the cure:
   - a hand-over typed after the agreed end can never be recorded;
   - an agreed section can be removed, and the agreed price of 10,000.00 becomes 0.00;
   - a discount belongs to the customer, not to one hire: 510.00 where 600.00 is due;
   - 8 days and 12 hours cost 425.00, expected 450.00;
   - a pump in repair cannot be booked for next week;
   - the hire of a lost pump cannot be closed;
   - the hire's own end is typed past the next customer and changes no booking;
   - a customer whose "On hold" box was never answered counts as on hold (with a rule of the owner);
   - a paid invoice and a used credit refuse Void with "Save unavailable" and no reason;
   - a job is cancelled with parts still out; a labour type in use cannot be ended; (a charge on an issued invoice could be changed: cured by batch 264).
5. **Cannot be set up**, with the refusal word for word: a second time price (S5, S7), percentages beside a bill at the reached price (S13), booking by kind beside by name (S17), a delivery job that hands over stock (S21), money back from a bill made ahead (S37).

## Files
- `test/helpers/proof-world.ts`: one company over the operation gateway and its pages; `proof-hire-price`, `-hire-stock`, `-hire-staff`, `-make-price`, `-jobs`: what the owner sets up; `proof-repair`, `-repair-days`: the clicks of a workshop day.
- `test/postgres/proof-hire-plans`, `-price`, `-rules`, `-staff`, `-stock`, `proof-make-price`, `proof-repair-bill`, `proof-repair-money`; `test/unit/proof-refusals`.

## Decisions
- One company per file, and one more set of pumps or one more job per scenario: a set-up takes two minutes, a scenario seconds.
- Hires run in June 2027, so that prices published today are visible and stock moves only forward. Late hand-overs run by the real clock.
- MAKE 33 wants a billed charge locked, REPAIR S1 g wanted it editable. BILLED-CHARGE-1 (batch 264) locks it while its invoice is issued; both tests say so.
- MAKE 4 and 8 need a second section type, because a total and a fill cannot share one.
- No expected-red controls: this packet changes no product code to break, and each TODAY WRONG test is itself red once the cure is in.

## Gates (sandbox PostgreSQL 16 en_US.UTF-8, Chromium, Node 22.22.2)
On this branch with BATCH-263 044fefa81 merged. PostgreSQL, 0 failed, 8 files, 70 scenarios or parts: `proof-hire-plans` 9, `-price` 8, `-rules` 4, `-staff` 1, `-stock` 18, `proof-make-price` 11, `proof-repair-bill` 10, `proof-repair-money` 9. Unit: `proof-refusals` 3 of 3. Typecheck, eslint and prettier on the touched files, `regen-shared --check`. The first staff run lost its browser to the memory of this machine, with four files at once; run again with less beside it, it passed.
Architecture, `test-reachability` and `repository-hygiene`: 36 of 38. "matrix lock and legacy-process waits" needs a real `docker ps`. **"CI assigns each executed-file artifact to one bounded download" is red because of this packet**: BATCH-263 stands at 301 database shards, the most that fit 32 to a download; these files need seven more, and the download ending in 2 holds 33. Any packet with a new shard meets it. Packing again gives 304 and does not help. The cure is one more download step in ci.yml, which is the batch's to decide.

**Time:** each file alone on one core, others beside it: plans 4:08, price 4:45, rules 9:19, staff 3:11, stock 4:14, make 6:06, money 12:25, bill 12:11. Side by side the set takes 12 to 13 minutes. **One after another on one core it takes 56, not the 15 the brief asks for**: eight set-ups take two to six minutes each before the first scenario.

## Not verified
- The scenarios the list names as not run: 11 of 44 HIRE, 28 of 41 MAKE and 32 of 41 REPAIR. Nobody knows about them yet. Of REPAIR were run S1, S2 a, b, f, S11, S25, S30, S31, S34, S36 and S37, most of them in part.
- Hosted CI and the full matrix. Nothing was sent to a real model.
- The scenarios signed in as ordinary staff are HIRE S1, S14, S20, S28 and S29. The repair jobs were run by the owner alone.

## Test it yourself
1. In a company with jobs that take parts and clock time, make a job "Pump" with 3 filters at 18.00, open it, take the parts, clock two hours at 64.00, complete it, press both bill buttons and issue: 182.00.
2. Press the bill buttons again: nothing new. Reopen the job, raise the line to 5, take 2, clock half an hour, complete, bill, issue: 68.00.
3. For something that is wrong today: put a price of 10,000.00 on a job of two sections, agree it, open one section and press Archive. The agreed price falls.
4. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/proof-hire-plans.test.ts` (4 minutes).
