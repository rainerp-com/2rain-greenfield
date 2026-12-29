Verdict: REVISE
ca9621d9c0e19e8b00625a456aa7043bb5cb327e

BUY-ENOUGH-1, round 2: the change 37f5a41a05..15c1c17245 against the order, and ca9621d9c0 after it (two lines of the record, both right). Read with git only. Nothing was run by the reader: green tests, red controls and seconds are what the lane's record says. Both blocks were found by following the code by hand; no test shows either yet.

## Blocks
**R1. A job made from the plan can still be made twice (the rest of B1).** Bought goods are cured; jobs are not.
- `buying-needs.ts` 975 gives the draft job the day `plan.neededBy`. `made-plan.ts` 583 takes that from the first missing part WITH a day and passes over what is missing without one, though the same sum counts that as wanted now.
- By hand: a crate takes 7 days, 3 used a day, spare 5, 26 in stock, 30 promised without a day, 40 promised for day 40. Missing: 9 now and 40 later. The list makes one job for 49, due on day 40. While it is a draft it counts. Once it is opened, all 49 are "too late", 9 are missing again, and a second job is proposed: 58 for 49. The 9 wanted now are also dated day 40.
- The lane's own rule says a promise without a day is wanted now, and such promises are ordinary. The spare hides the fault only while the spare itself is missing.
- This stood at 37f5a41a05 too; the first read missed it.
- Cure: where part of what is missing has no day and the item's days are known, the job is due on the first day it can be ready (`from`), or on `neededBy` if that is earlier. Test: this example; make, open, and both lists say 0. Red without the cure.

**R2. An item at its minimum can disappear without a word (an older warning is lost).**
- "What to order" named items whose open order in another unit hid the need ("Not looked at here, though it may have to be ordered"). `leftOutOf` names only items that were NOT read. With a plan and use or spare, every item is now read, so nobody is named. With use or spare and no plan, the same holds for each item used or kept spare.
- The row itself does not catch it: `buyingRow` looks at the minimum only if `listed`, and `listed` comes from the stock lists, which read the other unit wrongly.
- By hand: tiles kept in boxes, minimum 50, 5 there, 200 pieces on order, a declared 10 pieces to a box. The worklist reads 205, so it is not listed. Truly 25 will be there, but the level is set to 0, nothing is needed and the row is dropped. Before: named. Without a declared conversion it is still named (`notProposed`), so only the declared case is lost.
- The older test (`buying-orders-counting`, "left out for its unit") stays green because its design has no use or spare and no conversion.
- Cure: judge "below its minimum" by the corrected figures of the row, by the worklist's own rule, instead of by `listed` alone; the item is then proposed with the right number. At the least, go on naming it. Test it with a plan and without one.

## Cured, as far as reading shows
- **B1, bought:** each line has its own day; where the day stands on the order there is one draft for each supplier, currency and day, said before the yes. An item on two orders counts each by its own day; an earlier need is looked at on its own day; an unknown day counts as there.
- **B2:** open and draft jobs go into the one engine, are named in the sum and are taken off a minimum too.
- **Two people at once, or a list that changed:** the press reads again, compares what was read and reviewed, and checks the marks of orders and jobs under the lock.
- **The wall:** gone. Portions of 100, none dropped, sorted and paged after all are read. `ownTime` is opt-in and gives only the block's own second step a new clock; no other list's limit moves.
- **The small points and the missing tests** are there: return, voided shipment, move, count, a real person without the right. The posted rows for three of them are written by the test, and the record says so.
- **Tests:** each cure has a control aimed at the right line. The two older controls were re-pointed, not weakened. **Rule zero** holds: no page or document type is named.

## Small, does not block
1. A made item with a minimum above its use and spare can read "45" on "What to order" and "0" on the plan, for the plan knows no minimum. Older, but the record says "one number of one item": count it in both, or say it in the plan's words.
2. A day a person types that is later than an item's own makes that item proposed again after sending. Right, but the review could say so.
3. `ownTime` is honoured by the lists only. A report over the same source keeps its older time limit; on 10,000 items it may be refused. Not tested.
4. 40 to 50 seconds a page on 10,000 items is not usable until LIST-SPEED-1 is in; every step of a press costs it again.

## For the join with LIST-SPEED-1
- Read at 3acc5e4ddb; the tip ad8f05e8b8 adds only a note. The wide ask is ordered but not built yet, and a list still takes at most 100 record IDs.
- **One way of reading:** keep `listRows` of this packet as the only reader. LIST-SPEED-1 gives the server's own ask of up to 2,000 IDs; `listRows` uses it and `PORTION` becomes 2,000. No second reader beside it.
- **2,000 is the size of a portion, never a bound on the whole.** LIST-SPEED-1's order still speaks of "the 2,000 items it already has"; this packet took that bound away, and it must not come back. 10,000 items are then 5 asks a list, not 100.
- `portion` is also cut by `query.maximumResultCount`; the server's ask needs its own number there, or it stays at 100. The page limit of 100 for everybody else stays, and the wide ask cannot be made from outside.
- With portions of 2,000, measure again whether four at once is still wise. LIST-SPEED-1 should leave `buying-needs.ts` to this packet, and `buy-enough-many` runs again on the joined code, with its seconds.
