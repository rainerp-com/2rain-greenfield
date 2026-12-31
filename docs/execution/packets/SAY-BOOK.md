# SAY-BOOK: booking and clocked time say what they need

Status: CODE FINAL (closed: no page, right, migration or company meets it yet)
CI tier: pull request
**For the owner.** A check tells before anybody works with a set-up what in it will not fit. Of things that are booked, and of hours that people clock, it could only say "not known". Now it can tell.
- **An example.** A company lends lamps for a night watch, and its button "Hold Lamp" does not ask which lamp. The check now names that button and says that it has to say which one. Before, it said "not known" of every booking.
- **What it knows now:** hold, confirm, call off, other dates, hand over, take back, exchange, out of order for a while, no charge for a while, and putting right what was recorded; clock in, clock out, time put right, and what an hour of a person costs.
- **What did not move:** the headline count. Of 108 types that companies built it still says "nothing found" of 26: none of those designs has a booking or a clock. This is for the next ones.
- **What still stands in the way:** a type with stages of its own *and* a booking is "not known", because the check follows one row of stages for a record. And the ready-made buttons of a booking or a clock hide themselves by a condition that the check cannot read yet.
- **Three things of today you may want to know, found while pressing:** a record can be archived while somebody is clocked in on it, and that person can then clock in nowhere else; nothing can be handed over before its booked hour; and a business without a time zone is told only that a time "is not available".

Branch `packet/SAY-BOOK` from b4d65b8848. Grants, migration, table: none. `package.json` and two lists only by `regen-shared`. No file of an engine, a page, the walk, the check or the contract is changed.
**RULE ZERO. Which blocks make this?** None is made: it states what the engines ask, reads only what a design declares, and names no trade, record type or field. Its tests stand on made-up types (lamps, beacons, horns, shifts, errands) that ordinary changes of Customize make.

## What is stated, and the minutes it took (reading, stating, pressing)
| Act | Minutes | Where |
|---|---|---|
| Hold (`FIRST ACT SAY-BOOK`) | 17 | `config-blocks-booking.ts` |
| Confirm, call off, other dates, hand over, take back | 14 | the same |
| Clock in, clock out, time put right | 11 | `config-blocks-clock.ts` |
| Exchange; down, works again, taken off; charge stops, goes on; collected; corrections | 5 | `config-blocks-booking.ts` |
| What an hour of a person costs; one that goes out late | 4 | both |
| Lines that book, two at once, a check in between, a day clock, a record put away | about 20 | tests, and two needs |

- **Company facts:** the time zone of the whole business (bookings), the calendar of the company (clocks), and that a sign-in belongs to a worker (page "Staff"). The first two are set apart, and one may be there without the other. Nobody told: "not known".
- **What a booking keeps others from:** Archive, calling a record off and leaving the stage of a thing are refused while something is booked, also on lines. The check was silent on that before.
- **The stages** of the one booking, or of the clock, stand as those of the record where it has none of its own.

## Pressed, on PostgreSQL at the gateway (`config-booking.proof.ts`, `config-clock.proof.ts`, by hand)
- **220 presses in 18 tests, all green on the last tree:** 72 go, 148 are refused, each by the code or the stage that is stated for that act. And 18 ways that the check itself gave, pressed step by step: none refused.
- **Planted faults** (`config-booking.test.ts`, `config-clock.test.ts`): a button that does not say which thing or which booking, a box that is no must, nobody who may see what is booked, what has to match left empty, a stage that is gone, nobody who may put time right. Each is told by its right name.
- **What pressing corrected:** the zone is that of the business and not the company's; and going over my own list again showed one silence, a thing that every company shares. It is "not known" now.
- **The machine:** 299 new worlds (70000 to 70298), 46,744 presses, held against the check without and with my statements: the same count of every answer and of every find. 27 the compiler refuses, 2 could not go live, 54 were walked to the very end. It makes no booking and no clock, so it shows only that nothing else turned wrong. A first run counted for nothing (its program was newer than its database, no world went live) and was done again on this tree.
- **Time**, alone on the machine: the largest design 0.92 and 0.94 s, without my statements 1.02; the fullest booking design 0.03.
- **Gates:** both type checks, eslint, prettier, `regen-shared --check`, the expected-red names, and 392 unit tests of the check and its neighbours: green. `test/architecture`, all 65 files: every test green but 10, which are red on b4d65b8848 in this sandbox too (Docker, full history, a user who is not root). **Not run:** the full suite, and any other PostgreSQL file.
- **SETUP-CHECK-5** was not CODE FINAL at 18:19 UTC (tip 8ab863566), so it is not merged here and these tests are still to be run on it.

## Before and after
| | Before | After |
|---|---|---|
| 108 types a company built: nothing found / wrong / not known | 26 / 3 / 79 | 26 / 3 / 79 |
| our own 264 | none known | none known |

Both by `config-causes.mts`. None of its twelve designs has a booking or a clock, so nothing could move; the acts are reached by made-up types alone.

## What stayed "not known", and why (each by its own name)
- **Not pressed:** nobody came, how many, one that was out before we began, putting a thing on a booking later or taking it off, members of a set, how many there are and repairs of what is booked by the amount or by the kind, more than there is, a thing that is lost, an exchange written down as a record, stock that moves with a booking, a thing every company shares.
- **Clocks:** questions at the clock-out, work named there and then, a day that starts with a job, what the end of a day does with a job, a rate for a sort of work, clocks that move with a person or run side by side.
- **Hours that become a bill line** (`lines:time`, `earned:worked`): open in `config-blocks-bills.ts`, a file of SAY-1 that I was to leave alone. **Hours that become a cost:** only the rate is stated; a type that carries it is a cost object, whose key is open elsewhere.
- **Buttons with a condition** (`surfaces.composition.actions.conditions`) are open in the statements of pages. My tests take a copy without them to see that nothing else is open.
- **Which roles see a booking**, dates of a record that follow its booking, several boxes that have to match, a thing that begins where it is not booked: the walk does not follow them.

## What the contract could not say (nothing changed there)
- A record has one row of stages; a booking has its own beside them. Smallest change: a second row, one for each role that books. Until then the acts after Hold are open for a record with stages, or with two roles.

## Faults and oddities of today, not cured
- **RAN.** Archive goes while a clock runs on the record; the clock runs on, and its person is refused elsewhere (`timeClock.alreadyClockedIn`). Clock out still goes at the gateway (`0398_time_rules.sql`, `time_apply`: only a clock in reads `archived_at`); whether a page still offers it was not looked at. A booking keeps a record from its archive, a clock does not.
- **RAN.** Hand over before the booked hour: `booking.invalidStart`. No time zone of the business: `booking.endpointUnavailable`, which says nothing of the cause, and no page sets it.
- **READ, not pressed on the page.** Whoever may edit a record but not see bookings gets no booking button, and is not told (`apps/web/src/booking-task.ts`). A role billed by its time can be used once for each record (`refuseSecondPossession`, `booking-capability-executor.ts:348`).
