Verdict: ACCEPT
6dbe41e11471af3f46cfaff67ae882d0467a4243

Read of the difference from 72b8ade1b6: my two musts in `packages/postgres-provider/src/place-plan-engines.ts` and what their cures touch. Read with git only; nothing was run.

## The two musts are cured

**1. A trip that has left, or is out, takes no stop.**
- One function, `closedTo`, asks the clock of the database and the stage limit of the time change. It is asked in the list, for the chosen place, and again once the trip is held.
- The stage is also asked when no booking would change. A limit that cannot be read counts as closed.
- Both cases are tested on the made-up type, between the look and the yes and with a place from an older list. Two controls turn red for the named reason. The record says openly that no test sees the question under the locks alone.
- Both reviews say that nobody is told by itself.
- A company that limits no stage has only the clock. The record says so.

**2. The trip's own dates are said.**
- Both reviews show them old and new, or say that they stay as they are. A date this person may not see is shown as "not shown to you".
- They are in `agreed`, and are compared again at the yes. The rule for which date is written is the same as the writer's.
- Tested for both buttons.

**The shoulds are taken too:** roles the plan does not name keep their time and are named where that is too short; a start that has passed stays; "not booked" looks at the named roles only; times measured with real bookings; the join note.

## One should, for 3C or a small later change

**"Book the new times" is always refused where a role that is not named follows the same dates of the trip.**
- Example: vehicle and driver are booked as one set, both follow "leaves" and "home by", and the plan names only the vehicle. The button now moves only the vehicle. The writer asks for one moment for both (`#settleSetDates`) and refuses with `booking.datesShared`.
- Nothing is written, so there is no harm. But the button never works for such a company, and the words send the person to cancel and hold again. Before this change it worked.
- **Cure:** in `movesFor`, let a role that is not named move along when its own dates are the same fields as those of a named role that moves (`ownerDatesOf`). It is booked for the trip, not for a shift. One test with both roles following the dates.

## What 3C needs to know

- Every new way to put work into a trip or take it out has to go through `closedTo` once the trip is held, and through `doOnce` as one transaction. The list alone is never enough.
- "Fit in" lengthens all that was booked together; "Book the new times" changes only the roles the plan names. Undo by the second does not give the others their old time back.

## The owner's list

Unchanged: the right "Change times of <set>" waits for a yes, and the two buttons and the plan with booked roles stay closed until their review. This difference adds no right, function, table or migration.
