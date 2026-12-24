Verdict: REVISE
6927901e648413518d00a576a7b634c80fa0126d
Code review, round 1. By reading only, against the packet's own base 088454c48 (origin/packet/BATCH-263). Nothing was run. The plan is a view: slice 1 has no writer, so moving work, rights on a move and two people moving the same thing are not in this diff.

## Must change

**1. A record's own booking more than about 30 days ahead is not seen, and page 2 then shows another plan.**
`planAroundDiary` (`work-plan-read.ts`) reads a machine's diary only up to `max(lastShown, reach)`, and `reach` is where the work was just placed WITHOUT the unread booking. By hand, today Mon 2 Nov, saw 6 h, welder 8 h:
- A 6 h, due 18 Dec, itself booked on the saw Thu 17 Dec 08:00 to 14:00; B 6 h, no due date; C 8 h on the welder waits for A.
- First page: days 0 to 29 are read and A's booking is not among them. A stands on Mon 2 Nov, B on Tue 3 Nov, C on Tue 3 Nov.
- The same plan opened with starting day 10 Dec: `lastShown` is 51, days 30 to 59 are read too, the booking is found. A stands on 17 Dec, B on 2 Nov, C on 18 Dec.
Two people get two different promises, and claim 4 ("its own booking is its fixed time") and "page 2 shows the same plan as page 1" are not true. The tests book on day 1 only.
Wanted: every planned record's own live booking of its machine is known before anything is placed, whatever day it is on, or the diary is read up to it. Test: the example above on both pages, `lines` equal, with a control.

**2. A double booking is hidden.**
`dayRoom` counts at most `atOnce` places used, and `workPlanPage` works out `other` as `total - left - ownBooked`. When a record's own booking overlaps another one, the overlap disappears:
- Saw 6 h on Tue. A is booked 08:00 to 14:00, and a hidden record is booked at the same time by Overbook (0197). `taken` 6, `left` 0, `ownBooked` 6, so `other` is 0. The page says "A 6 h, 6 h of 6 h", with no mark.
- The everyday case needs no Overbook: a machine out past its agreed end has an open-ended stretch. A's booking on Wed still shows as firm and alone, although nobody knows when the machine is back.
- Two visible own bookings at the same time show "12 h of 6 h" and no word about it.
Claim 3 ("no hour is given twice") and claim 7 ("never silent") do not hold here. Wanted: a mark on the record ("It is booked at the same time as other work"), without the name of what may not be read, and the other booking's hours in `other`. Tests: Overbook with a hidden and with a visible record, and a machine out past its end; one control.

**3. An ordinary busy shop gets no plan at all.**
The diary is always asked for 20 resources and 31 days at once, and 0110 answers `partial` above 1,024 uses, completed and returned ones included. A repair desk with 20 technicians and 3 bookings a day has about 20 x 3 x 22 = 1,320 and is refused for good with "There are more bookings in this time than can be read at once". The reader can do nothing: fewer days on the page do not make the question smaller. This is one of the two trades the record names. The refusal is honest, but asking for fewer resources or days when an answer is partial (halve, down to one resource and a few days) solves it; refuse only when that is still too much. Then measure again WITH bookings: the 1,000 jobs on 40 stations had none, so the diary's cost (pages of 100 segments, each one a whole call) is not in the 0.9 s.

## Small, same round
- **What is left out is not counted.** Records in a stage without a meaning are nowhere on the page, and their hours look free; a stage added later does this silently. Say "12 records stand in stages that are not in this plan" (only those this person may read). Likewise "Not every Station without work is listed" should give the number.
- `page.restart` (a booking made between two pages of the diary) is reported as "too many bookings". Read again once, or say what happened.
- A person who may read Job bookings but not those of another record type planned on the same machine gets no plan. Safe, but the form and the limits should say so.
- Working hours that pass midnight (22:00 to 06:00) cannot be declared: `BookingResourcePlan` wants from before to. That is older than this packet; add it to the limits, since a night shift gets no plan.
- A refused diary is an SQL error caught inside the page's shared snapshot, which leaves that transaction aborted. Nothing reads after it today (`rendered` ends the reads). A savepoint, as `calendar_page_read` has, would keep it so.

## Holds
- **Only what this person may read:** a line, a name, an ID in a day and the counts on the page come from `visible` records only; hidden work and bookings are one sum for each machine and day; waiting for hidden work says "Other work" without a date. Machines are limited to the companies this person reads. The diary is asked as this same person through the ordinary read, and a refusal gives no plan.
- **Another company:** its work takes hours and shows as a sum, as the design read allowed. Clocked time is asked for each record in its own company.
- **0272:** same signature, owner, grants and answers as 0161; only where the right is decided changed. No wider right. Both people of a robot's grant are still checked for each company.
- **Days:** company time zone; today is what is left in whole quarters; the hours of a day are real instants, so the night the clocks change is an hour shorter.
- **The plan itself:** I worked the A, B, C example and the row for 13:00 through the code: right. Circles, cancelled, archived, down, no hours: each has its reason.
- **An app without the part:** the new source kind is a separate arm, reader 207 only for it, the stylesheet only on its page. The equal digests are the lane's figures, not repeated here.
- **No new right, account, tax or shared setting.** The two booking reads are the ones the booking calendar makes, under rights that exist.
- **Design read:** 2, 3, 5 and 6 are built; 1 except for far bookings (finding 1); 4 except for page 2 and the measurement (findings 1 and 3); 7 and 8 belong to slice 2, not built.
- **Controls:** 14, each changed text is there exactly once at this commit, and each entry lists its kills. I did not run them. None covers findings 1 to 3.

## Join
- Migration 0272 is free on BATCH-263 (last is 0271); renumber if another piece took it. Reader 207.
- Three older tests moved shard; run pack-postgres-shards and regen-shared again at the join. `TIME-TOTALS-1` and `LINE-HOST-1` controls were re-pointed to 0272: a renumber must move them too.
