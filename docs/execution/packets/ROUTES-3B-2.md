# ROUTES-3B-2: fit one stop into a trip, and book the new times

Status: BUILT (final in the lane; one independent reader follows)
CI tier: pull request
**Since then:** both buttons open each by its own name (`fitIn`, `bookNewTimes`), by the owner's yes of 31 December 2026; the work plan itself stays closed. See [OPEN-FOUR-1](OPEN-FOUR-1.md).

**Which blocks make this, and can a company build the same without us?** Its two record types with a work plan at a place, a booking set, and two buttons that it adds, words, moves and takes off itself: “Fit in” on the piece of work, “Book the new times” on the trip. Yes, all in Customize, by hand or through the assistant.
Second half of slice 2 of [ROUTES-3](ROUTES-3.md); its page there holds the design as cured. It stands on [ROUTES-3B-1](ROUTES-3B-1.md), whose note for whoever joins holds here too.

## Rights and grants
- **None new:** no right, function, login, role, grant or table.
- Migration 0405 (provisional) replaces one function more, `booking_record_hours`: it also answers which booking, its revision, its group and set, and the thing. The same callers as before. Its text is that of 0292 with those five values.
- A press asks every right that it uses: to read all that the plan rests on, the bookings of the trip among them; to change the link and the order; and for the booking the rights to change its times. “Change times of (the set)” is **NOT approved yet**; until a company gives it to a role, a trip whose set has to be longer is not offered.

## What a company sets up, and what a person does
- **In the work plan at a place: “It books these”.** Which link of the trip names what is booked in which role. Then the plan says so where the two differ: chosen and not booked, booked and nothing chosen, another one booked, booked from too late or until too early. Each is “does not hold”, in the list, beside the trip and at the Leave rule. Longer than it needs by an hour or more is only said.
- **Fit in.** Up to five places in trips that are there, the least minutes more first, with the stop before and after, leaving and back. Below it: why others do not fit, and how many were looked at. One choice shows the old and the new plan and what is booked; one yes does all of it.
- **Book the new times.** After an ordinary edit made a trip longer or shorter. It stands on the trip only while the two differ. It changes only the roles that the plan names; whoever was booked with them keeps their time, and a start that has passed stays.
- **Both say before the yes:** the trip's own dates, old and new, or that they stay; and that nobody is told by itself.

## How it holds
- **One transaction**, for the review (which is undone) and for the yes alike: the booking through its own door; the trip, its stops and the work held; all read anew and compared with what was read; the link and the order through their ordinary doors; the plan checked once more. One part refused: nothing was done. Once only, by one key.
- **Every live booking of the trip in a named role is compared**, booked with the set or by the role's own Hold, which does not look at the link.
- **A trip that has left, or is out, takes no stop.** The clock of the database and the stage limit of the time change (of all that a change would move) are asked for the list, for the chosen place and once the trip is held, also where no booking would change. A company that limits no stage has only the clock.
- **Not known is no yes.** Work without a pin, minutes or an amount that a limit asks for gets no place, only what is missing. A trip that does not hold now gets no offer and is named with why.
- **What is hidden stays hidden.** Whoever may not read one part of the plan has no button. A thing that is taken is “not free for the longer time”: never by whom or until when.
- **Two people:** nobody waits. A row that somebody holds is tried again, four times in about a second, then said.

## Done when
| | |
|---|---|
| Every row of the design's page, on the database | `test/postgres/place-plan-fit.test.ts` (16) |
| What is booked compared with the plan; the best place; the order numbers | `test/unit/place-plan-route.test.ts` |
| Said, changed and taken off by form and assistant; the two buttons | `test/unit/booking-set-times-customize.test.ts`, `test/unit/step-buttons.test.ts` |

## Controls (`test/evidence/ROUTES-3B-2.expected-red.json`)
`pf-trip-held`, `pf-booked-is-what-is-checked`, `pf-bookings-their-right`, `pf-left-takes-none`, `pf-out-asks-the-stage`: all red for the declared reason and restored. `hire-right-over-keeps-the-dates` points at 0405 now; red and restored.
The last two take the question away in all three places at once: the yes reads all anew first, so no test sees the one under the locks alone.
**Three guards have no control, because each alone changes nothing that a test can see:** the comparison under the locks, “it is in no trip yet”, and the last check of the plan. Each was taken away alone and all tests stayed green, since the others catch the same. With the lock of the trip and the comparison both away two people are put into one place (2 instead of 1), so the test does see the fault.

## Measured
200 trips of ten stops and one of 60, database and all: 1.2 to 2.2 s. The search alone: 60 stops 76 ms, 200 stops 0.6 s. It gives way to other work between two places, so there is no thread of its own as the page had it. It stops after 400,000 stops looked at, some six seconds, and says “Looked at 60 of 200”.
With bookings: five booked trips, each tried with its bookings and locks and offered, 2.5 s. The 200 trips and the one of 60 with eight booked ones that are all taken (all eight tries used): 3.1 to 3.3 s.

## Gates
Node 22.24 and PostgreSQL 16 in the sandbox; pins that need Node 22.22.2 were not looked at here.
- Types (both halves), ESLint and Prettier on every changed file, `regen-shared --check`, expected-red validate (8,714 entries), language-coverage preflight: clean. Schema snapshot made again on a `C.UTF-8` cluster.
- PostgreSQL, all pass: `place-plan-fit` 13, `place-plan` 12, `booking-set-times` 9, `-page` 2, `hire-dates` 6, `hire-right` 8, `change-link-button` 10, `guard-move` 7, `link-later` 12, `migrations` 10.
- Unit, all pass: 24 files, 732 tests, with the assistant's first call, both ways of Customize and the pairs of parts among them.
- Architecture, every file. What fails, fails for this machine alone: `dependency-boundaries` 17 to 19 and `repository-hygiene` 10 need a real Docker, `test-lock-observability` 8 and 20 a user that is not root, `ci-checkout` 2 older history than this shallow clone holds.
- Not run: the full suites, a real browser, a real model call.
- After the review, on Node 22.22.2: types, ESLint and Prettier on what changed, `place-plan-fit` 16, `link-set-later` and `general-blocks` 13, the two new controls. Nothing else was run again.

## Limits
- The best eight places are tried with what is booked. Where all eight are taken, the ninth is not looked at, and the reasons say so trip by trip.
- **A role that no link names** (a person chosen by hand): “Fit in” makes it longer where it was booked together with the others, never shorter. “Book the new times” leaves it, and says so where it is too short for the trip. Booked by itself, it is neither moved nor compared: it may be there for an hour only, such as a loading place.
- Work that has records which follow it is refused in words, with where to do it instead.
- “Book the new times” books what the plan needs. If another thing stands in the way, it says that something is not free; the calendar says what, to who may read it.
- Not here: a new trip, a trailer that joins, loading places, undo as a press.

## What opens, and what it means for the owner
Nothing opens with this. When you say yes, each by itself:
- **A plan compares what is booked** (`declarePlacePlan`, with it): a trip that is not booked, or booked too short, cannot leave where the Leave rule waits for the plan.
- **The two buttons** (closed as every button that starts an engine's action): one press can change a trip, its order and all that is booked for it, after a person read it and said yes.

## Test it yourself
1. Customize: the trip and stop of ROUTES-3A, a booking set with “the times can be changed”, “It books these” in the work plan, a button “Fit in” on the stop, a button “Book the new times” on the trip.
2. A booked trip with two stops, and a stop that is in no trip. Press “Fit in”: read the places, choose one, read the new plan, say yes.
3. Give a stop of it 30 minutes more: the trip says that it is booked too short. Press “Book the new times”.
