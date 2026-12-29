Verdict: REVISE
544525f1179608f88b163607e7c0a840322d0c82

Code read of ROUTES-3B-1, from f2930ef126. Read with git only; nothing was run. This part is the booking set: changing all times together, and a role that books what a link names. Placing whole work on a route (3B-2) is a design here, not code.

## Musts

**1. After a company changes working hours, a booked set can no longer be moved to other hours.**
- `booking_guard_plan` (0197) runs on every booking that takes new time. It puts today's plan of the vehicle or person (working hours, days off, capacity) into that booking's `binding`.
- The new lines in `0405_booking_set_times.sql` (lines 219 to 223 of `booking_apply_kit`) then compare the whole row with the history. Only the times and the deadline are left out, so `binding` differs and `booking.evidenceMismatch` is raised.
- That is not a refusal in words. The whole press fails, and fails again each time. It happens to every set that was held before the company set, changed or removed such a plan for one of its things, as soon as that thing gets time outside its old hours. Only cancelling and booking again helps, and the place can be lost by it. Changing one booking alone (0397) has no such compare and works.
- **Cure:** leave `binding.resourcePlan` out on both sides of that compare, for example `#- '{binding,resourcePlan}'`; all else stays compared. The compare at Confirm has the same fault from 0141 (a hold that stands while the plan changes): cure it in the same line, since the function is replaced here anyway.
- **Test:** hold and confirm a set, publish working hours for one of its things, move the set to a free time outside the old hours: it moves. Publish between Hold and Confirm: it is confirmed. The nine tests set no working hours, so they cannot see this.

**2. "Nothing else can be booked for it" is not true.**
- The link is checked only when the set is held, confirmed or moved. The role's own Hold is still there, asks for no yes, and does not look at the link (`booking_apply`, the hold branch). With it a planner can book another vehicle than the record names, or a trailer while the link is empty.
- Customize says it (`render.ts`, `setLinks`), and the record says it to the owner twice ("nothing else can be booked for it"; "what the record says goes along is what is booked, and nothing else"). The owner would say yes to a protection that is not there.
- **Cure, either one:** (a) refuse the role's own Hold, in words, when an active set books that role by a link and the link names something else or nothing. It has to be asked where the record is locked, in the writer. Or (b) say what is so, in all three places: "When all are booked together, … The role's own Hold can still book another one." With (b), 3B-2 has to compare the trip's links with every live booking of the trip, not only with the set; write that in the page of slice 2.
- I would take (b) now: it is small and replaces no further function.

**3. When this joins main: new numbers, and the newest list of closed parts.** The record calls 0405 provisional; this is what goes wrong if only the file is renamed.
- 0404 to 0407 are taken on main, and 0408 to 0411 on packet/BATCH-291. Next free today: 0412 for 3A's file and 0413 for this one.
- `staff_member_closed_part` was written again in main's 0407. The text here is older. As the files stand, 0407 runs last and drops the lines of 3A and of this part: both would be open in the real sign-in on the database side. Renamed with the old text, it drops the four newer lines of 0407 instead: `noOther`, `posts`, `field` on a linked step, and `stockBack`.
- **Cure:** take the newest text at that moment and add only the lines of 3A and 3B-1. `booking_apply_kit` is still the text of 0141 on main and in 290 and 291, so that part is safe.
- The reader number 285 for operations is taken on main (`RATE_ASKS_OPERATION_READER`), and so is 3A's surface reader 292. Batches 290 and 291 take more. Give new ones.
- This does not hold up the lane.

## Shoulds

1. **A link that has to be filled and is empty.** The page of Hold still lets a person choose a vehicle by hand, fill in all the times and say yes, and only then says that the link is empty. Say it when the page opens.
2. **A true swap within a set** (one thing in two roles that change places) is refused as "not free". The record says so; the person reads only that it is taken. Fine for now.
3. **The assistant's card** says "changes the times of all 3 resource positions" also where one was left out. Say "all that is booked together".

## What was asked, and holds

- **Rule zero:** holds. Any set of any company has it; no trip, route, trade or page is named. Set up, changed and taken off in Customize, by form and assistant alike.
- **Musts of the design read:** all six are in the page of slice 2. In code here are only the fourth act, the role that may be left out, and the listed right. Hidden bookings, the search with its limit, "not known", and the presses as company buttons are to be read again with 3B-2.
- **Rights and functions, from the migration to the list:** two functions replaced, none new, no grant, login, role or table. That agrees with the record. Both new parts are closed in the worker and in the database, on this branch.
- **Companies apart:** the company of the record and of each thing is checked under the lock; the link is read from the locked record, never from the request.
- **Who sees what:** a refusal says "not free", never whose. Changing times needs the right to read the record, its bookings and each thing.
- **Two planners at once:** same locks in the same order; one wins, the other is told. Tested.
- **A record that was changed, cancelled or archived:** refused by its revision, its stage or the read; Cancel is not kept back by the link.
- **Once only:** one receipt; the same press again gives the same answer; the record's dates are written once, in the same transaction.
- **Not in this part, so not judged:** stops, addresses and hours of stops, a driver who was told, 200 stops. A set has 20 roles at most, so time and memory are no question here.
- **Controls:** the five take away what they name and fail for that reason. Older ones were pointed at the new text; none was dropped. `ci.yml` only adds the two test files and spreads the list again.

## The list for the owner

**One new right, not approved yet:**
- **"Change times of (name of the set)"**, one for each set where a company turns this on. Whoever has it can move everything a record has booked together, such as vehicle, trailer and person, to other times in one press, after reading it and saying yes. No role gets it by itself, not even one with every right; the company gives it by name. The owner's seat has it. The person also needs the right to change the hours of each role in the set.

**Two things that stay closed in the real sign-in until the owner says yes, each by itself:**
- That the times of a set can be changed.
- That a role books what a link of the record names. Before asking, must 2 has to be settled, so that the sentence the owner reads is true.

Nothing else: no new function, login, role, grant or table.
