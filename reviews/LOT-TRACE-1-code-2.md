Verdict: ACCEPT
af66ab735ad95cb1f999644d7ea73d88c67b9ae2

Second look at LOT-TRACE-1: only the changes since 0a76e755b8. Read with git; no test was run by this reader.

## The four points
1. A long trace cut in silence: cured. Movements are read in portions of 4,000, and whether there is more is counted before undone rows are left out. Both reads report it, and "everything found" is refused when anything was left unread. Of a record only the finishes are read (or only the takings, on the way back), so its many parts cannot push the finish out. Tests: 300 jobs of 14 parts give all 301 numbers; 4,500 carried movements before the use change nothing; past 40,000 it says so and cannot be held. The first two would fail on the old code; the third has a control.
   Not tested by itself: an undone taking exactly at the limit. The order of the code rules it out.
2. A held number that is reserved: cured. It is off the stock whole, and its reservations are off the reserved figure, so it is not counted twice. A held place still comes first. X 6 with 4 reserved, Y 4 with 2 reserved: usable 4, available 2, to buy 22; I worked the sum out again and it is right. The control turns it red. Pick sheets keep their own count, which already has every reservation off.
3. Who gave it back is named: cured, with a row of its own (how much, how much came back, on which day last) and a counted sentence above the list, in the file and in the review of a hold. Tests: all given back, a part given back, a part put back on a job. No control, and none is needed: without the cure the rows are not there.
   A part put back whole is not held with what was made. That is right, and the row and the sentence say so.
4. "Also came in" and "maybe" are tested both ways. The comparison behind the lock is tested with a posting that is really open, and has a control.

## The day a movement keeps (46714b38fa)
- Booked back in time: right. The kept day is worked out from the moment the movement counts from, not from when it was typed in. A check on the table compares the two for every row, so the day can be neither another one nor empty.
- The company's own day: it is the day of the business's calendar (its time zone and its hour of day change), the same day the stock books and the period locks use. It is the same function as before the change, so no shown day changes.
- One calendar serves all companies of a business today: nothing writes a calendar for a single company. If that comes, this list follows the stock books, which is what it should do.
- "Came back, last on" is the latest such day of the returns: the same answer as before.

## Nothing new broken
- The note on a record's page and list names no type of record. It asks for the right to read reservations, and stays away where nothing is held.
- The stricter rule for a move into another held place only refuses more. The control turns it red.
- No new function, table, grant or tick. `stock_trace_facts` says one thing more: whether goods went to another company of the same owner.

## Small, none blocks
- The review of a hold also counts a move to another own company that was undone since: "went to another company of yours. They are not held there". Count only rows with something left.
- The lock test needs its posting to end within the two seconds a hold waits. On a very busy machine it could get "busy" instead of "changed": a chance red, not a fault.
- `-edges` takes about 60 s longer than its estimate: set the estimate at the join, before the queue.
