Verdict: ACCEPT
0195f3f0f26da1aaf6c294abd784a414b271e38f

BUY-ENOUGH-1, round 3: only ca9621d9c0..0195f3f0f2, against R1, R2 and the one minimum. Read with git; nothing was run by the reader. Green tests and red controls are what the lane's record says.

## R1, a job for what has no day: cured
- `made-plan.ts` gives a job the first day it can be ready where part of what is missing has no day, or the first day given if that is earlier. The draft takes that day; the box and the review say it and why; it is in what is compared at the yes.
- The example of round 2: 49 on the first day it can be ready. Draft or opened, it counts for all of it: 0 on both lists, 49 made and not 58. Bought goods had their own first day already; the same numbers are now a test.
- Without a lead time, or where no use or spare counts, nothing is judged late, so the day stays as it was.

## R2 and one minimum on both lists: cured
- The minimum is now part of the one sum, by the worklist's own rule (at or below it, or below zero) over the corrected figures: other units, jobs, and with a plan also promises in another unit. Both lists take that number.
- The larger of the minimum and the rest counts, never both. A unit nobody declared: the item stays, is named and gets no number. An item with no use or spare and no plan is not looked at, and is named as before.

## Two examples by hand
1. **A minimum and a part without a day.** A lamp takes 5 days, minimum 8, spare 4, 12 in stock, 14 promised without a day, 20 for day 25. By day 5: 14 + 4 - 12 = 6 without a day; 20 later; 26. The minimum: 12 - 34 = -22, so 30. Both lists 30, one job, due day 5. Opened: 42 cover all 38; 8 will be left, which is the minimum: 0. Before: the plan said 26, due day 25, and asked for 6 again.
2. **Another unit that also comes late.** A tile kept in boxes, minimum 40, 6 there, 100 pieces (10 boxes) on day 20, 7 days, 2 used a day, spare 3. The worklist reads 106 and sees nothing. True: 16 will be there, so the minimum asks 24; use and spare ask 14 + 3 - 6 = 11. Proposed 24, for day 7. Sent: 30 on day 7 cover 17, and 40 will be there: 0.

## Tests and the rest
- Each cure has a control on its own line: `be-undated-made-twice` ("too late to count: 49 EA") and `be-minimum-in-another-unit` ("SPARE disappeared", with and without a plan). The step with the jar needs 45 on both lists; the old plan gave 0. The bought half of R1 was green before, and the record says so.
- `be-minimum-forgets-jobs` moved with its line and is judged by a unit test. No older assertion is weakened. The new test file has a shard of its own; no other shard was lost.
- The record says what `maximumResultCount` needs: a number of its own that only the server gives, used for `recordIds` and `pageSize`; 2,000 a portion, never a bound on the whole. For the join: the check of a list's `recordIds` also stops at a hundred, and needs the same exception.

## Small, does not block
1. A part with a minimum that open plans also need is topped up in two goes: minimum 50, 5 there, 30 needed for a job not yet opened: 45 now, 30 more once it is opened. The total is right (75) and nothing is bought twice; it was so before.
2. A job now due earlier wants its parts earlier. Parts ordered by hand for a later day can then be shown as too late and be proposed again. True to the new day, and the sum names the late order.
