Verdict: REVISE
d7b9f30c644b1e2bea56fc7918d4a49cac5353d9

Read with git only, nothing run: the difference from 381b9868c4 without the merge, and the mending c7785c7310.

**Must 1. The total of lines is told to who may not read the lines.**
- A limit may count a total of lines (`BoundNumber.total`). `Reads.number` in `place-plan-read.ts` adds it up straight from the lines' table.
- Lines have a read right of their own (`..._lines_read`), and on the record that total is withheld without it (`rollup.lineQueryId` in `semantic-query-gateway.ts`).
- `planRests` (`place-plan.ts`) names the total's fields, but not the lines' list. So a person without that right reads the sum in "on board after it", in "what to look at", and in the refusal of the Leave condition ("11.5, 1.5 more than the 10 there may be"). The page, sort, filter, file and assistant all rest on the same `planRests`.
- Cure: put the lines' list of every total into `queryIds` and `wholeQueryIds`; the condition takes its `readQueryIds` from there. `buying-needs-source.ts` and `linked-paper.ts` name the lines' list already.
- Test: the made-up type "by its lines", for a person without the lines' right, in the list and at the action. `one-list-away` cannot find it: it accepts "the same as ever".

**Must 2. Unknown time is counted as zero, and a wrong latest leaving is told.**
- `planTrip` (`place-plan-route.ts`) gives the checker 0 for empty minutes (`seconds ?? 0`) and 0 for an empty leaving. The checker then succeeds, and `checked.times ?? (known ? ... : null)` tells its times; `known` is asked only where the checker fails.
- Empty minutes at the first stop: every later arrival, "late by" (0), the way back and "Leaves at the latest" are told as if that stop took no time. Somebody who goes by the latest leaving on the trip leaves too late.
- Empty leaving, no windows: the stops are reached on 1 January 1970.
- The design (section on the list) says "not known, never zero". The test 'what is empty is not known, and never zero' looks only at "holds" and the words, not at the times.
- Cure: where `known` is false, tell no arrival, begin, leaving, wait, late, way back or latest. Count two equal or empty order numbers as not known here too. Test each of those columns for null.

**Shoulds**
1. "Leaves at the latest" is also told where the load is not known (what it does is empty, or it names no carrier). Moving things aside takes minutes nobody counted. Leave it empty there.
2. No test crosses midnight or a change of clocks. The code reads right (whole seconds between instants, the day said where it is another one); one test of each in a zone that changes would hold it.
3. 200 trips of 60 stops are 12,000 stops: past the limit of 5,000, so the whole list is refused in words. Say in the record what a company then does (a shorter period), and that 60 stops a trip was not measured.
4. No control takes a list away from `planRests`; after must 1, one for the lines' list.

**Held, looked at field by field**
- Must 1 of the design otherwise: every field, date, address, stage, choice and link of the plan, and both lists and those behind the links, are in `planRests`, for list, figures and condition alike. Hidden titles are replaced. The refusal says why only with every list and `planTold`; else "something you cannot see".
- A role kept to its own records cannot stand beside a plan on any type the plan reads: `ownRecordsProblem` refuses it, whichever came first.
- Rule zero: no type, page or button of ours. Both change kinds are set up, changed and taken off in Customize; taking off is refused while an action or a limit rests on it. A made-up type is tested.
- By hand: 30 minutes of driving and 45 there, done by 10:00, is leaving 08:45 at the latest; leaving 09:00 ends 10:15, 15 late. 14,000 less 4,000 empty is 10,000 on it. Right in the tests.
- Cost: two statements for all trips, the rest is arithmetic; recorded 0.13 s for 1,000 trips of 5, 0.68 s for a page of 4,953 stops.
- 0404 is the function of 0403 with one line more; no right, role, table or new function. The worker and SQL close the same part.
- The four controls take away what they name, and fail with the words that belong to it.
- The mending c7785c7310: times handed back, wishes one by one, kept work, crowding elsewhere: no fault found.
