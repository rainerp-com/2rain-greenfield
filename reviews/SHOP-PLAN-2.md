Verdict: REVISE
285e34c9e8cb90ced8dd0752488ea3f98b126a58

# SHOP-PLAN-2, full review (design and code; there was no design read)
Read: `git diff 0b441ccf4 285e34c9e` and the code round it. Everything below was worked out by hand from the code; I ran nothing.
**The design is right and the core holds.** The planner puts nobody in two places, is bounded and gives one answer for one input. The write is one transaction through each record's ordinary Edit. Three product faults block; each has a small cure.

## Blocking
### B1. Work that has begun gets a new "planned start" every day
`work-plan.ts:535` (`beginning`) starts begun work today: only the hours left are placed. `work-plan-read.ts:596-604` compares that with the written start, and `work-plan-dates.ts:240-247` offers it for writing. Neither looks at whether the work has begun.
- Job "Gate", 12 h on a station of 8 h a day. On Friday a person uses the dates: start Mon 2 Nov, end Tue 3 Nov. Monday: 8 h clocked, stage "started". Everything goes to plan.
- Tuesday the page lists Gate under "Written dates that no longer fit" (Mon is written, the plan says Tue). That is untrue, and it happens for every job that runs over more than one day, each day.
- "Use these dates" writes start Tue 3 Nov over Mon 2 Nov: the date is the plan's own, so nothing protects it. A record that follows the start (the handover of the repair shop) moves with it. The day the work really began is lost.
- The same with all hours used and the stage not closed: start and end both become today, each day again (`work-plan-times.ts:735-749`).

**Cure:** once work has begun, its start is neither compared nor written ("it has begun; the start stays"); only the end is. Begun means only what the design and the clock say: a stage the company put under "started", or clocked or running time. Do not use `WorkItem.begun` as it is: it is also true where the reader may not see the time (`work-plan-read.ts:376`). With no hours left, write no date.

### B2. Behind a booking, the plan goes on without whoever was not free during it
`holdBooked` (`work-plan-times.ts:616-642`) leaves such a place out of `chosen`. `placeBooked` (657) then lays the rest with `h.chosen` alone.
- (a) Job "Frame": booth 6 h, Ann 2 h, and Ann is booked for it Tue 8 to 10. The booth is booked by other work Tue 8 to 10. `chosen` = Ann, 2 h; `runFrom` has no length above the 2 h already done and returns `[]`, which is not null. The plan says **Tue 08:00 to Tue 10:00**, 6 h left. The booth's 6 hours stand on no day, other work gets the booth, and "Use these dates" writes end Tue. Due Tue counts as met; right would be Tue 16:00 at the earliest.
- (b) Job "Hull": booth and Ann 12 h each, booth booked Tue 8 to 16, Ann away on Tuesday. The other 4 h go on Wed 8 to 12 with the booth alone, though Ann is free on Wednesday. Ann's hours are nowhere, and another job may have her on Wednesday at 8.

The page says "not free then: Ann", so the gap at the booked time is told. The false end and the missing hours are not. The test at `work-plan-times.test.ts:408-415` looks only at the start, the mark and the name.

**Cure:** the booking stands and the missing one is named, as now. Behind it the work needs all its places again: whoever was missing keeps his own full hours from there, and a place with nobody free then is chosen anew. The end is the last of them. If they never meet: not planned, with the reason. (b) then ends Thu 12:00 if Ann's 12 h all stay to be done (Wed 8, Thu 4); say in the record which reading is built.

### B3. Money dates are written although the record and the refusal say they cannot be
`datesHeldElsewhere` (`work-plan-binding.ts:45-63`) knows only `billingPlans`, `periodFrom`, `booking` and a follower's `date.to`. The owner reads: "not one that a booking, a price or another rule uses" (`work-plan-revision.ts`, `written`).
- **Collecting invoice:** `documentGenerations[].target.sources[].earnedFieldId` must be a plain date (`document-generation.ts:2714`), so "Planned end" can be chosen there. Job "Rail", 1,200.00, billable, planned end Fri 30 Oct. The button writes Mon 2 Nov, and Rail leaves October's invoice for November's.
- **Calculated amount:** Days = planned start to planned end, Amount = Days x 90.00. The button moves the end from 2 to 4 days: 180.00 becomes 360.00, on up to 50 records with one yes.

The review shows dates and followers only (`reviewed`, `work-plan-dates.ts:240-255`), so nobody reads that an amount or an invoice changes.

**Cure:** the same list also holds each date a collecting invoice counts by, a price list is chosen by, or a stored calculation or a total's window reads. The refusal sentence is then true. No live plan has written dates yet, so nobody loses anything. If a harmless formula ("days late") should stay possible, show the old and new amount in the review instead; the edit is already rehearsed there.

## Small product points for the same round (they block nothing alone)
1. **Half-done press.** `#openFollows` looks for the receipt of the first edit only and then answers `done` for all (`module-runtime-interpreter.ts:2786`; `record-follows-press.ts:658`). One person with two tabs, at one moment: yes to {A, B} and yes to {A, C}. The second waits, finds A's receipt, and writes C **without its followers** and without comparing what was read. Cure: `done` only when every key has its receipt; when only some have, the usual "something changed".
2. **Earliest end missed.** Places are filled in the order of Customize (484). Helper 1 h and welder 4 h, both from Bob (free all day) and Zoe (free until 9): the helper place takes Bob (equal ends, name first), the welder is Zoe, end Tue 11:00 instead of Mon 12:00. Cure: fill the longest place first.
3. **Own hours a day** are cut from the end of the shift (163-182). Ann with 4 h of a shift from 8 to 16 is free only 8 to 12. A booth booked for the job 13 to 15 says "not free then: Ann", and a booth free only from 13 on gives "never free at one time". Both are untrue. Cure, or one line under Limits.

## Worked out by hand, not held by the tests
| Case | Answer of the code | Right |
|---|---|---|
| Two jobs, both name Ann, 4 h and 3 h, two booths | 8 to 12, then 12 to 15 | yes |
| Any two of four for 4 h; Ann booked 9 to 16 | Bob and Cem 8 to 12, not Ann | yes |
| Named helper 1 h, booked 8 to 10; booth 4 h | 10 to 14, helper 10 to 11 | yes |
| Booth 9 to 17, person 8 to 14, 7 h, not to be cut | no shift holds it, and it is said | yes |
| Quote with priority 1 against agreed work with 9, same person | agreed first | yes |
| Named person away all Monday | starts Tuesday | yes |
| Sunday 1 Nov 2026 in New York, shift 0 to 8 | 9 hours, clock right (instants throughout) | yes |
| Work given up or done | no longer an item, holds nobody | yes |
| Work clocked over several days; missing at a booking | B1; B2 | **no** |

## What holds
- **Writing:** plan read again at the yes; bound to dates, revisions and the sentences of what follows; one commit. Company, stock and request keys come before the rows, records in one order. Machine and stock bookings use a date with a time, which the button cannot choose. Followers move or refuse the whole press.
- **Rights and companies:** every kind of machine and person on the page is asked for; kinds only another plan names never leave the read; work of others is one sum. The write is for a person on a page only, same origin, own Edit right. The assistant has no door to it. Wired in the local app alone. No new role or permission.
- **Who does not use it:** old planner, old reader number, same queries. The page of a plan of before gains one sentence ("Due ..., planned ...") on late work.
- **Controls:** 5, all in bookings, permissions and separation. The 563 older entries on changed files each find their text exactly once.

## Tests owed (with figures)
1. B1: 12 h, 8 done, the next day: the start stays and nothing "no longer fits"; all hours used; and for a reader without the right to the time.
2. B2: both cases with start, end and the days of each person. The test of made-up shops has no work with a booking of its own; add some and check that every place got its full hours.
3. B3: each kind of date is refused by name. Small point 1: two tabs, and C's handover.
4. A press of 50 with a follower each: a rehearsal may take 15 s in all (`REVIEWED_STEPS_LIMITS`); nothing shows that 100 edits fit.
5. A job with goods reserved on its lines, two such jobs in one press against a stock press: the new stock lock for `edits` is run by no test.
6. "All or none" (`shop-several.test.ts:774`) turns any thrown error into "refused, B" itself; assert the real answer. A stage closed for editing has no database test.

## For the join into batch 279
- **CLOCKS-1, silent:** it adds running time to `clocked` in `readWorkPlan`, a few lines from this diff. Hours left then shrink while the page is open, and a forgotten clock drops out again: the end moves and written dates "no longer fit". The cure of B1 must count a running clock as begun in the joined text too. Run B1's test with a running clock after the join.
- **Untrue after the join:** the record's "still takes no running clock off", and any page or approver sentence taken from this side. CLOCKS-1's words count.
- `clockedBy` "all" or "also" with two running clocks: both are added up. One test with 2 x 1 h.
- `company-rule-pins.json` and `staff-kind-fields.json` are changed by both: take them again, never one side. Page reader 248 and shard 675 are provisional.
- **The record is not finished:** Status BUILDING; `@@CONTROLS@@`, `@@GATES@@`, `@@FILED@@` stand open. This review accepts no proof.

## Filed
- Hours used and nobody chosen: the page names the first candidate as if he did it (739).
- A refusal while the locks are taken is told with the name of the first record (`at` = 0).
- `show('changed')` inside the `catch` can throw past the answer (`work-plan-dates.ts:371`).
- Booth and person booked for the same work on different days: the person's own day is not mentioned.
- For a timed plan, `behind` names all agreed work on that machine between two days, full or not.
