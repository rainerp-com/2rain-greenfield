Verdict: REVISE
54eb0a1ce2e49a3cde04947d79b2fd392555b624

Read with git only, nothing run; code looked up at 57116e55c6, where this page is the same. **The direction is right: the booking first, one new act of a set, no second kind of booking.** Six musts, each with its cure. With them in the page the lane builds; no second read of the design.

## Musts
1. **The page names no general block for its presses.** "Fit in", "Use this plan" and "Book the new times" have no home, and no change kind is named.
   - Cure: each is an entry of `STEP_CATALOG` with an engine half (`step-engines.ts`), behind a button the company adds, words, moves and takes off (`addPopupActionRevision`, `engineAction`). The places are the choices of one ask, old and new plan the part `changes`, the comparison `stillAgreed`, a second press `did`. No page of ours. New in Customize then: which link of the trip goes with which role (in `declarePlacePlan`) and the two parts of `declareBookingSet`. Test on a made-up type.
2. **Step 5 cannot run where it is put, and the check can be skipped.** `invokeAll` refuses inside another write (`host.inside`), and `settle` is inside one. And `settle` runs only when a booking is pressed: a stop that fits into the booked time, or a trip that books nothing, would get no lock and no fresh check.
   - Cure: neither side holds the other. One outer transaction (`commitConfirmedSteps`, as confirmed lists use) with children in this order: the booking, if one has to change; else the lock of the trip. Then the trip, every stop that is written and the new work `FOR UPDATE NOWAIT`, all else `FOR SHARE NOWAIT`; the plan read anew and compared; each edit through its own ordinary door. Any refusal undoes all.
   - The new work must still be in no trip: two people may fit it into two trips with two vehicles, and then no diary is shared. Test it.
   - Confirm needs the numbers that hold gives, so its yes is attested after the hold, bound to that attempt.
3. **The vehicle that is checked need not be the one that is booked.** After the yes somebody changes the trip's link from lorry 1 to lorry 2. Limits are then checked on 2, 1 stays booked, and 2 looks free. The page speaks only of longer times.
   - Cure: the list, "holds" and the Leave rule compare each role's booking with the trip: another one, a link filled and nothing booked, booked and the link empty, begins earlier or ends later than booked. Each is "does not hold", in words. The writer refuses a set whose member is not what the link names.
4. **Hidden bookings give their time away.** "Taken from 09:00 by a booking you cannot see" is against the page's own "not shown here, without a time".
   - Cure: a time or a name only for who may read that booking; else "not free then". Offers, reasons and "why the others do not fit" rest on `planRests` with the lists of 3A must 1, on the bookings, and on what "must match" reads. Trips and vehicles left out are "some are not shown", with no count or name. "Booked until 14:00" rests on the read right of the trip's bookings. The order of the places uses minutes only, no price of a person.
5. **200 trips cannot be searched as described.** `fitInRoutes` takes 20 runners and 100 stops in all and throws above that; at its full budget it works 3 to 4 seconds. The page gives no cost.
   - Cure: nobody else moves, so ask trip by trip: only trips whose time can meet the window of the work, first those with the shortest detour, under one budget for all, in a thread of its own. Say "looked at 60 of 200" when it stops early. Measure 200 trips of 10 stops and one of 60.
6. **Unknown must not be offered.** The page does not say it, and the reader of 3A counted empty minutes as 0.
   - Cure: work without pin, minutes or an amount that a limit asks for gets no places, only what is missing. A trip that is not "holds: yes" gets no offer and is named with why. "Not checked" is said beside the offer. At the yes "not known" refuses like "no".

## Shoulds
1. **Rights: not quite none.** A set mints one permission for each act today; the fourth act mints a fourth. List it: off until the company gives it to a role. Each member's own right is asked as well.
2. **The fourth act** needs its own time for each member, the comparison for kinds (`booking_class_check`) and `booking_check_remaining`, as the single change of dates has. "Must match" and working hours come by themselves: their triggers also run on a change. The trip's own two dates are written once for all members (today: `booking.datesShared`).
3. **"After leaving" has no sign.** A set takes only scheduled roles, which are never "in use". Go by the stages in which the act is allowed, chosen by the company.
4. **A trailer that joins:** cancel, then hold takes a new diary after rows are locked, against the one order. Lock the diaries of both sets first, or leave it out.

## Can it be smaller? Yes
- **3B-1:** the fourth act and the role "only if chosen", alone, with one full run. Yes to question 2: billing reads booked time.
- **3B-2:** fit in to trips that are there, the yes, "Book the new times", the comparison of must 3.
- **Later:** a new trip (which vehicle with which person is a search of its own), the trailer that joins, loading places, and "undo" as a press: taking the stop out and "Book the new times" does it with the same checks.
- Question 1: the booking first, yes; but in the outer transaction of must 2, not in `settle`.

## What holds
- A set knows three acts and takes all roles or none; both are true, and `booking_apply_kit` is the one place to change. No new function a login may call, no table. Nothing half booked: one refused member takes back all.
- Two people, one vehicle: the diaries put them in a row, and the second reads 9,000 of 10,000. The controls are the right ones; add one each for musts 2 and 3. Both parts of the set and the three entries stay closed until their own review, in both lists.
