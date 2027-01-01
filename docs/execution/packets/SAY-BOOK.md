# SAY-BOOK: booking and clocked time say what they need

Status: CODE FINAL (closed: no page, right, migration or company meets it yet)
CI tier: pull request
**For the owner.** A check tells before anybody works with a set-up what in it will not fit. Of things that are booked, and of hours that people clock, it could only say "not known". Now it can tell.
- **An example.** A customer keeps a bike too long. Until it is back the program refuses every new booking of that bike, also for next month. The check now says so where a bike is booked.
- **What it knows:** hold, confirm, call off, other dates, hand over, take back, exchange, out of order, no charge for a while, putting right what was recorded; clock in, clock out, time put right, what an hour of a person costs.
- **After its read (REVISE)** two refusals were missing, each in several places: a thing that is out past its hours, and a record that ends while its thing is out or somebody is clocked in. Both are told now, and a list read from the database turns red when a new refusal comes and nobody states it.
- **What did not move:** of 108 types that companies built it still says "nothing found" of 26. None of those designs has a booking or a clock.
- **What still stands in the way:** a type with stages of its own *and* a booking. It is told in one sentence: "This check cannot yet follow a Rental that has stages and a booking. Try it once yourself." And buttons that hide themselves by a condition.
- **To know:** a record can be archived while somebody is clocked in on it, and that person can then clock in nowhere else until they clock out.

Branch `packet/SAY-BOOK` from b4d65b8848; for the cure `packet/SAY-LEDGER` at 89499fa120 was merged first (it holds SAY-1, SETUP-CHECK-1, main's batch 303). Grants, migration, table: none. `package.json` and two lists only by `regen-shared`. No file of an engine, a page, the walk, the check or the contract is changed.
**RULE ZERO. Which blocks make this?** None is made: it states what the engines ask, reads only what a design declares, and names no trade, record type or field. Its tests stand on made-up types that ordinary changes of Customize make.

## What is stated
| Act | Where |
|---|---|
| Hold, confirm, call off, other dates, hand over (late too), take back, exchange, down, works again, charge stops and goes on, collected, corrections | `config-blocks-booking.ts` |
| Clock in, clock out, time put right, what an hour costs | `config-blocks-clock.ts` |
| What a booking or a clock keeps others from: archive, calling off, leaving a stage, **the end of a record** (header and lines) | both |

## The cure: a class, not a few places
- **The list** (`config-booking-guards.ts`, `.test.ts`) uses `reachFrom` and `gapsOf` of SAY-LEDGER, moved to `config-guards.ts`, not copied. For each of 19 acts: the functions it runs, every trigger on the tables they write, every code. Each is stated, "not known" by the name of its setting, or explained in one line; six planted guards and four planted refusals turn it red, and so does a statement that is taken out.
- **It reads more than before:** a refusal that is handed back (`RETURN … 'refused'`) and not raised. Bookings do that. For the books it found eight refusals of a payout that their list had missed; they stand under `payouts` now, which was "not known" already.
- **By hand,** for the list cannot see TypeScript: I went through `booking-capability-executor.ts`, `time-clock.ts` and `record-finish.ts`. Each code there stands in a list too (`BY_HAND`), and a new one is red.
- **B1** (`record-finish.ts`): on each action after which none leads on: only what is out counts, and only where there is a Return; for clocks on calling off as well, and not where the action waits for the clocks by its own rule. Where the action moves the thing itself, it is "not known" whether that gives it back (pressed once: it went).
- **B2:** at Hold, Change hours and Exchange. `newEndTaken` at a late hand-over; `historicalOverlap` at hand-over and exchange, pressed.
- **S1:** two lists that share no answer are a fault, told once, at Hold; a list and a typed box, or a check of the company on either, are "not known" (`keptTo`). **S2** as the review says. A hold of a minute and a half is told as 90 seconds. What a clock asks is named part by part (`asks.atEnd`, `breaks`, `late`, `over`, `approve`).
- **What the list found beside the read,** all pressed: a return that is taken back when somebody booked the thing since, or when the two do not match any more; "works again" and "charge goes on" before they began; collected before the charge stopped; a stop that is history, or that meets an earlier one; an exchange before the hand-over; a late hand-over after 31 days, by who may not change hours, or at an hour that is not there; an hour that comes twice in time that is put right.
- **Found by the merge:** since 0479 bookings read the calendar of the whole business and no more its frozen copy. Statement and test world follow. An owner can set it by a button, once that is opened; no page of ours does.

## Pressed, on PostgreSQL at the gateway (`config-booking.proof.ts`, `config-clock.proof.ts`, by hand)
- **332 presses in 33 tests, all green on the merged tree:** 151 go, 181 are refused, each by the code or the stage that is stated for that act. And 18 ways that the check itself gave, step by step: none refused. The reader's designs are among them, each wrong one with its right twin.
- **The machine** (300 worlds) makes no booking and no clock, so it could find nothing here, and was not run again. Before the cure: 299 worlds, all the same with and without my work.

## Gates, on the last code
- **Green:** both type checks, eslint and prettier on the touched files, `regen-shared --check`, `scripts/check-expected-red.sh`, and 344 tests: all twelve `config-*.test.ts` and `config-statements`.
- **`test/architecture`, all 65 files:** green but for tests that this sandbox cannot run (a real Docker, full history, a user who is not root), in `ci-checkout`, `dependency-boundaries`, `repository-hygiene` (the wait of the matrix) and `test-lock-observability`; the last is red on `packet/SAY-LEDGER` here too. `tenant-completeness` is green with the stand-in for Docker.
- **Time,** alone on the machine: the largest design 0.98 s, the fullest booking design 0.05.
- **Not run:** the full suite, `check-records.sh` (it asks for the full history), the PostgreSQL files of others, any page in a browser.

## Before and after
The 108 types a company built: 26 nothing found, 3 wrong, 79 not known, before, after and with the cure (`config-causes.mts`). Our own 264: none known.

## What stayed "not known", each by its own name
- **Not pressed:** nobody came, how many, one that was out before we began, a thing put on a booking later or taken off, members of a set, repairs of what is booked by the amount or by the kind, more than there is, a thing that is lost, an exchange written down as a record, or whose thing an action brings to a stage, stock that moves with a booking, a thing every company shares.
- **Clocks:** what a clock asks, work named there and then, a day that starts with a job, what the end of a day does with a job, a rate for a sort of work, clocks that move with a person or run side by side.
- **Hours that become a bill line** (`config-blocks-bills.ts`, not mine), buttons with a condition, which roles see a booking, dates of a record that follow its booking, one of several boxes that has to match.

## For the brothers (nothing changed there)
- **CHECK-JOIN-1:** a second row of stages, one for each role that books or clocks; `notFollowed` and `sayerOf` then go. When 304 comes, `BUSINESS_ZONE` gets the page and right of `setCalendar`.
- **What steps took** (third part of `finishRefusal`: "still has what … took") is stated by nobody; it belongs to the steps over a link.
- **RAN:** Customize restricts an action by the key under which a role is stored (`staff-business:lender:…`, `customization-service.ts:3892`); the check compares it with `roleKey` of the design, does not find it, and says that the role can.

## Faults of today, not cured (another lane has them)
- **RAN again here.** Archive goes while a clock runs on the record; its person is refused elsewhere (`timeClock.alreadyClockedIn`) until they clock out, which still goes.
- **RAN again here.** Hand over before the booked hour: `booking.invalidStart`. No calendar of the business: `booking.endpointUnavailable`, which says nothing of the cause.
- **Put right:** I wrote that booking buttons are missing without a word for who may not see bookings. They are not: the page says "You cannot see this …'s bookings" (`bookingNotices`, `apps/web/src/booking-task.ts`; read, not opened in a browser).
- **READ.** A role billed by its time can be used once for each record (`refuseSecondPossession`); in the check it is "not known" by `billingPlans`.
