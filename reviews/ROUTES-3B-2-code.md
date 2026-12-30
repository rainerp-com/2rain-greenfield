Verdict: REVISE
72b8ade1b6e8214c422395d73d294b58e3c506af

Code read of the cures of ROUTES-3B-1 and of ROUTES-3B-2 (fit a stop into a trip; book the new times), from 544525f117. Read with git only; nothing was run. Both musts are small and sit in `packages/postgres-provider/src/place-plan-engines.ts`.

## Musts

**1. A stop can be put into a trip that has already left.**
- Only the list of places leaves such trips out (`places()`: `leaves === null || leaves > now`). The place that was chosen (`fitIn.read`) and the write under the locks (`doOnce`) never ask it.
- A planner opens the list at 7:50, the trip leaves at 8:00, the planner says yes at 8:05. The stop goes into the trip and the others get new turns. The plan says it holds, and the driver, who is gone, knows nothing.
- The trip's stage is not asked either. The page of slice 2 says that after leaving "the stages in which a role may be moved decide". They are asked only when a booking has to change. A stop that fits within the booked time goes into a trip that is already marked as out, without any question.
- **Cure:**
  - Ask `leaves > now`, by the clock of the database, for the chosen place too, and again in `doOnce` once the trip is held. Refuse in words.
  - Where the trip has booked roles of the plan, ask the stage limit of their time change also when no time changes. Do not offer such a trip in the list.
  - Say in the review that nobody is told by itself.
  - Tests on the made-up type: left between the look and the yes; marked as out before its time, with a stop that fits in the booked time.

**2. The trip's own dates change and the review does not say so.**
- `doOnce` sends `ownerDates` with each time change, so the trip's own dates (such as "home by") are written along with the booking. For "back by" the plan even drops the old limit for that reason (`openTrip`).
- `planParts` shows Leaves, Is back and Booked, but never that the trip's own dates are written. Bills or messages of a company may rest on those dates. The page of the set does say it ("The own dates of this … change with it"); both new buttons do not.
- `ownerDates` is also missing from what the yes is given to (`agreed`).
- **Cure:** show it in both reviews, old and new, or that they stay as they are. Put it into `agreed`, so that a difference at the yes stops it. One test for each button.

## Shoulds

1. **"Book the new times" shortens roles that the plan does not name.** `movesFor(…, false)` sets every member of the set to exactly leaving until back. A helper booked for the whole shift is cut to the trip, shown only as "what goes along". Only lengthen roles that are not named, and show each role's name.
2. **The same button fails once the trip has started.** If the booking began earlier than the new leaving, the new start lies in the past and is refused (`booking.startInPast`). Keep the booked start once it has passed, and change only the end.
3. **"It is booked for the time it needs" can be untrue.** It counts any booking of the trip, also when the role named in the plan has none. Count the named roles.
4. **The time measured leaves out the expensive part.** The 200 trips of the test have no bookings, so up to 8 trial runs with real bookings and their locks are not in the 1.2 to 2.2 seconds. Measure once with booked trips. The comment at `FIT_BUDGET` says half a second for 400,000. The record measures 0.6 s for about a tenth of that, so a full look is nearer 6 s. Correct the comment or lower the budget.
5. **Join note:** add `booking_record_hours` to the functions written whole again. On main and in batch 291 its last text is 0292, so nobody's lines are lost today.

## What was checked and holds

- **The three musts of 3B-1 are cured.** New working hours no longer stop a move or a Confirm (tested, two controls). Way (b) is said in Customize and in the records, and the plan compares every live booking in a named role with the link. The join note is there.
- **The six musts of the design read are cured.** One part stays open and is said in the record: no thread of its own. The first sifting by opening hours is not there either; the budget and "Looked at x of y" stand in for it. No harm.
- **Rule zero:** two catalog entries behind buttons a company makes itself; no type or trade by name; tests on made-up types.
- **Rights:** no new right, login, role, table or function. One more function is replaced (`booking_record_hours`), with the same callers.
- **Who sees it:** stops, addresses and hours only for who may read all lists behind the plan whole. A thing that is taken gives "not free", without a name or time.
- **Two planners, press twice, stop in the middle:** all is one transaction. The trip, its stops and the work are held and read again; a changed fact stops it; the same form does it once.
- **200 stops:** at most 200 for each trip and 5,000 in one look, and it says so when it stops earlier.

## The owner's list

- **One right waits for a yes:** "Change times of <set>". It is new since 3B-1; this part adds none.
- **Closed until its review:** changing the times of a set, a role that books what a link names, a place plan with booked roles (the plan waits as a whole), and the two buttons.
