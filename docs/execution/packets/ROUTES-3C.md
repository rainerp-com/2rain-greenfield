# ROUTES-3C: plan a day

Status: BUILT (final in the lane; one independent reader follows)
CI tier: pull request
**Since then:** the button opens by its own name (`planDay`), by the owner's yes of 31 December 2026. See [OPEN-FOUR-1](OPEN-FOUR-1.md).

**Which blocks make this, and can a company build the same without us?** Its two record types with a work plan at a place, and one button on the list of the pieces of work, which it adds, words, moves and takes off itself. Yes, all in Customize, by hand or through the assistant.
The last slice of [ROUTES-3](ROUTES-3.md); its page there holds the design, as built. It stands on [ROUTES-3B-2](ROUTES-3B-2.md) and BATCH-303: begun at 0a74f34d82, with 1459431a8 of it merged since.

## Rights and grants
- **None new:** no right, function, login, role, grant, table or migration.
- A press asks: to read all that the plan rests on, whole, with how urgent each piece is and what stays; to change the link; to edit the piece.
- New number of a reader: surfaces 416 (provisional), only for a plan that says what counts for a day.

## What a company sets up, and what a person does
- **In the work plan at a place, all of it optional:** the number that says how urgent, the yes/no “it stays where it is”, and in minutes what one trip less, a minute of waiting and uneven trips are worth. Without a word of it a minute of waiting counts as one of driving, and the rest nothing.
- **Plan a day.** A person names the day and reads: who goes with whom, in what order, when each is reached and where each is now; what comes out; what was not placed and why; what is left as it is and why. One yes writes all of it or nothing.
- **Nothing that is booked changes, and no date of a trip.** Every trip stays inside what it has booked.
- **Undo, said before the yes:** putting the pieces back by their links and numbers brings back all of it; the last column says in which trip each one was and the number that stands in its record.

## The two points of the read of 3B-2
- **“Book the new times” works where a role that is not named stands by the same dates** as a named one: it moves along, date by date. The same hours alone are no reason.
- **“Fit in” says who has to be set back by hand**, with the time they have now; what was booked for longer than the trip needs is named as well, for “Book the new times” books what it needs. That button names who stays booked for longer.

## The read (claude/review-ROUTES-3C-1, REVISE at 9f66c93fd3), cured
The number in “Where it is now” is the one in the record, with a test that puts all back by it (10, 20, 30); a refusal always names its piece. All four shoulds are taken.
The second read is ACCEPT at 1d0d2a8894. Three of its shoulds are ROUTES-3C-SMALL, a commit of its own on packet/ROUTES-3C-SMALL with its own read: a refusal of one piece has the words of its button; a piece that its stage closes stays in its trip with its number; its stage is asked as the change of a link asks it. Run again: types, lint, `place-plan-day` 11 and 13, `place-plan-fit` 16, `place-plan-route`.

## How it holds
- **The search only proposes.** Every trip is judged by `planTrip`, which the list and the Leave rule use: before it is shown, and once more after it is written, with its order, when it is back and when what stays begins. No yes: that trip is left as it is, or all goes back.
- **One door.** The one transaction of “Fit in” takes several trips now: trips, pieces and what they link to are held in one order, `closedTo` is asked of each, what was planned from has to be what is held, and every link and number goes through its ordinary door.
- **The plan stands nowhere.** At the yes the day is read and planned anew; another plan than the one read is refused.
- The search has a thread of its own, two at a time in one server. It counts its steps and reads no clock: the same day gives the same plan.

## Done when
| | |
|---|---|
| Read, written and taken together, on the database, on a made-up type | `test/postgres/place-plan-day.test.ts` (11) |
| The plan itself, against figures by hand | `test/unit/place-plan-day.test.ts` (12) |
| Said, changed and taken off by form and assistant | `test/unit/declare-place-plan-customize.test.ts` (8) |

## Controls (`test/evidence/ROUTES-3C.expected-red.json`)
`pd-left-gets-none`, `pd-urgent-its-right`, `pd-same-date-moves-along`, `pd-kept-keeps-its-time`: all red for the declared reason and restored. `pf-trip-held` of 3B-2 quotes the lock as it stands now; red and restored.
**No control, because each alone changes nothing a test can see:** the comparison of the day under the locks (the yes reads and plans it anew just before), and all or nothing (the test makes the database refuse the last piece, and nothing of the others is written).

## Measured (sandbox, four processors)
- 40 of 45 pieces into 20 trips of twelve hours each: 6.2 to 8.4 s to read, 9.9 to 13.4 s for the yes, which reads it again. A changed link takes 0.16 s in the review and 0.09 s in the yes, a number 0.02 s.
- The search alone, 100 pieces and 20 trips: 2.2 s.

## Gates
Node 22.24 and PostgreSQL 16 in the sandbox.
- Types (both halves), ESLint and Prettier on every changed file, new document names, `regen-shared --check`, expected-red validate: clean.
- PostgreSQL, all pass: `place-plan-day` 11, `place-plan-fit` 16, `place-plan` 12.
- Unit, all pass: `place-plan-day` 12, `place-plan-route`, the four `route-*`, `declare-place-plan-customize`, `step-buttons`, `staff-review-kinds`, `reader-rung-registry`, `ai-builder-parity`, `link-set-later`, `booking-set-times-customize`, `customization-two-stage-draft` (the assistant's first call stays under 16,384 bytes).
- Architecture: hygiene, engines, reachability, refusal words, purity, run-commit pass; the test of the matrix lock needs a user that is not root.
- After the merge of 1459431a8, again: types, both database files of the buttons (11 and 16), `day-spans`, `design-writes`, `closed-parts-kept`, `place-plan-day`, `reader-rung-registry`, `general-blocks`, hygiene.
- Not run: `change-kind-descriptors` (it reads commits this shallow clone does not hold), the full suites, the build, a real browser, a real model call.

## For whoever joins
- Nothing of the database changes. The reader number 416 and suite `postgres-916` are provisional.
- A moment is told as a day by the calendar of that moment (`calendarOfMoment`, `calendarOfDay` of CALENDAR-SET-1), in the one place `dayOfMoment` of `place-plan-read.ts` and for the end of the day.
- `holdPlanLinks` takes `tripIds`, not `tripId`.

## Limits
- It is a search, and the review says so: a better plan can be there.
- 40 pieces with one yes, 20 trips and 100 pieces in them. If more than 40 would change trips, it looks once more with fewer and lets nobody change trips.
- A kept piece in the middle of a trip lets new ones in only where its own time does not move: mostly after it.
- A trip with no booking has only the clock: a stage “out” closes it only where a role is booked and its stages are limited.
- A piece whose stage lets nobody change it is not placed, and is named; one that is in a trip stays there with its number and at its time, and the others go round it. What else refuses one piece (a record that follows it) stops the whole yes, by its name, and nothing is written.
- The review holds the trips and pieces it changes for as long as it tries them (some 6 s for 40): who saves one of them meanwhile waits or is told to try again.
- Not here: a new trip, another round to load, another person than usual, “must match” (the booking obeys it), wishes in words.

## What opens, and what it means for the owner
Nothing opens with this. When you say yes: **the button “Plan a day”** (closed as every button that starts an engine's action): one press can change the trip and the turn of 40 pieces of work, after a person read the plan and said yes.

## Test it yourself
1. Customize: the trip and stop of ROUTES-3A; in the work plan a number for how urgent; a button “Plan a day” on the list of the stops.
2. Two trips tomorrow, two stops in the wrong one, three in none. Press it, name tomorrow, read the plan, say yes.
3. Press it again: nothing is to be done.
