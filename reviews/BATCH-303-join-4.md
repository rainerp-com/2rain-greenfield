Verdict: ACCEPT
9007c315f82a896aa013b3deb35dc2ef4d491c99

The fourth read of the join BATCH-303, with git only; nothing was run. Read: the difference 1459431a83..9007c315f8. The pieces that came in were read by others (each ACCEPT, at the commits the record names) and are not read again; where two of them went on after their read (SMALL-FIXES-1-KIND, QUERY-TRIAL-1), that tail was read here.

## Musts

None. The must of the third read is cured: 2639fb7c11 is in, by a merge without a conflict. That it builds is the desk's word.

## The hours of a booking that is moved (0454)

It holds.
- **Every caller was gone through.** `booking_resolve_window` is given the hours the booking has now in four places that write or lock (Change times, going out late with a new end, the set, and the span that is locked first), in the look before the set is written, and in the question about a start after the hand-over. All six read the typed hours the same way now, so no two of them can disagree. A new booking and an import give none, and stay as they were.
- **The pages, the plan of a trip and the dates of the record** work out hours by the zone of now, which is the zone the engine takes at the moment it decides. The offset is sent along where an hour happens twice, and always by the set and the trip.
- **An end nobody touched stays the same moment,** to its last digit, so a booking that is out can still get a new end.
- **Bookings by days** keep the zone and the hour they were made with.
- **A set** still compares the two moments that were read with those it writes.
- **Money:** no reckoning reads the typed hours beside the old zone; bills go by the moments.
- **The migration** stops if the text it changes is another one. The picture of the database differs by this function alone.
- **The test** moves a Denver booking to 18:00 in the new zone and asks for 17:00 UTC; with the old text it is another moment, so the control turns red for its reason.

## Shoulds

1. **Working hours and days off are still judged in the old zone.** `booking_guard_plan` hands `NEW.calendar->>'zone'` to `booking_plan_refusal`. A booking of a person or thing with working hours, made before the change and moved after it: typed 09:00 of now is judged as an hour of the old zone. In the day it is refused ("can be booked only inside its working hours"), though the page says it is free, since the search asks by the zone of now; in the evening it can go through outside the working hours, and a day off is shifted by the same difference. No other moment is booked than was typed, and cancel and hold again helps, so it is no must. Cure: in the same list of 0454, the zone of now for this check, as for the hours; one test with working hours, before the zone button is opened for a customer that uses them.
2. **One place still tells the typed hours without a zone.** `booking_move_open` answers `entered_interval` start and end, and `bookingsOfRecord` (`record-facts.ts`) prints them as they are in "is booked … to …". For a booking made before the change these are hours of the old zone, for one moved since they are hours of the new one, and nothing says which. The calendar page was cured of just this. Cure: take `from` and `until`, which are in the answer already, in the zone of now, as it is done for "now".
3. **The checks in the record are still of an older tree:** 296 at c110f6b0bc, `place-plan` 12, 922 shards; the three new controls and the runs after 1459431a83 are not named. This was should 5 of the last read. Write what was run on the tree that is JOINED.
4. **The count in the owner's list.** "Twelve functions … and these six" counts `booking_apply_kit` twice: beside the six there are eleven, seventeen in all.

## What else was looked at and holds

- **OUTSIDE-1-A7 at the join.** Both sides of each conflict are there: the reader numbers, the imports, the two lists of what is kept from a person (plan and amount), the words of "What this step still needs". `usesOn` came in whole. The look takes no lock, for the new amount goes by the same `hold` as before; `paid-amount` asks `needsBeside(['billsPaid'])`. The field of the amount stands in the condition itself, so a kept field is found.
- **Readers:** operations 414 paid amount, 415 plan holds, 416 times of a set; pages 416 plan a day. All stand in `line-host`, the page's one too, as the read of ROUTES-3C asked.
- **ROUTES-3C** is letter for letter as read in its engine, its plan and its reading of trips.
- **QUERY-TRIAL-1 beside CALENDAR-SET-1:** the trial and the live query both make a day of a moment by the calendar of that moment.
- **BLOCKS-PROOF-1:** the part "TODAY WRONG" and the list that went round the fault are gone; the query is asked straight away, with the figures as before.
- **The notice of a new version** points to the press only where that press is on the page.
- **The tails:** KIND changes one sentence and adds one test; TRIAL adds one test. 296: after a Stop nothing is noted as read, and a type is named.
- **Lists:** by a script over the git texts, every numbered PostgreSQL suite has its script and stands in `ci.yml`. The original text of all 68 controls of the pieces in this difference and of their neighbours stands exactly once in the file it names.
- **RULE ZERO:** the join names no type, trade or page.

## For the owner

Nothing new opens. No new function, table, right, role or login in this difference. One function is said anew, `booking_resolve_window`, and the record has it: hours typed to move an older booking are hours of the time zone of now.

## What I could not check

That the tests and controls ran as said, and that the recorded words of customer B changed only by what the pieces brought.
