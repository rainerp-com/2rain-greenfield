Verdict: REVISE
37f5a41a05683d56f7b658db3f3aff7661caeff1

Read: d1387751165ec16ef169d16d72f1dc469210a96a..37f5a41a05, with git only. Amounts are worked out by hand from the code; nothing was run. The arithmetic itself (`enough.ts`, `made-plan.ts`) is right in every example I worked. Both blocking faults are in what is handed to it, and both make a company buy twice.

## Blocking

**B1. An order the list made itself is counted as too late, and the same goods are proposed again.**
- `packages/postgres-provider/src/buying-needs.ts:1080-1087`: one draft for a supplier gets ONE expected day, that of its slowest item (`Math.max(...lead)`). `buying-orders.ts:1113` and `:1146` write that day on the order, or the same day on every line. Until now it was only a day to read. Now `comingLines` (`buying-orders.ts:344`) reads it, and `made-plan.ts:466-485` leaves out what comes after the item's own delivery days.
- Case: clay has 7 delivery days, 3 a day, 5 spare, packs of 10, 8 there. Glaze from the same supplier has 30. One press makes one order: 20 clay and some glaze, expected in 30 days. While it is a draft it counts. Once it is sent, clay reads "On the way, but too late to count: 20 on day 30", 21 + 5 - 8 = 18, and **20 more are proposed**.
- It needs only two items of one supplier with different delivery days, and use or a spare switched on. No test has that: in `buy-enough.test.ts` both items have 7 days.
- Cure: give each line its own day (today plus that item's delivery days) where the expected day stands on the line, and where it stands on the order make one draft for each supplier, currency and delivery day, unless the person typed a day.
- Test: that case, order sent, clay proposes 0.

**B2. "What to order" does not see what is being made, and now lists every made item that is used or kept spare.**
- `packages/postgres-provider/src/buying-needs.ts:289-311` adds every item with use or a spare to that list, made ones too. `buying-figures.ts:234-249` (`enoughRows`) then calls the engine with `makes: []`, and nothing on that path reads the records that make something.
- Case, an item both bought and made: tiles, 7 days, 3 a day, 5 spare, packs of 10, 8 there, a job for 20 tiles open and ready on day 5. "Plan for made parts" says 0 missing. "What to order" says "On the way by day 7: 0", 18 needed, **order 20**. With a preferred or last supplier the row is ready to press, and 20 are bought beside the 20 being made. The sentence "on the way: 0" is untrue as well.
- Older in part: an item below its minimum or short for an order already stood there without its jobs. New is that each used or spare made item does, and that the list now claims to show the whole sum.
- Cure: where the design has a plan for made parts, read the open and draft records that make these items (`makingOf`, already exported) and hand them to `enoughRows` as `makes` with their days, withheld if the person may not read those records.
- Test: the step "what is made" in `buy-enough.test.ts` already has a job for ten tiles; ask "What to order" for TILE there too, with the job ready on day 5 and on day 9.

## Small

1. **More than 2,000 items used shuts the whole list** (`buying-needs.ts:294`). Before, only short items counted towards that limit. A distributor with 2,500 items that moved in the period loses the list on the day it switches use on, and is told to "Archive items you no longer use", which is wrong advice. It is said and never silent, so not blocking; decide it before the distributor set-up uses this.
2. `buying-needs-source.ts:250`: the list still says a row is "below its minimum or short for open orders". Now it can also be one that will not last until goods are here.
3. `enough-read.ts:81-99` asks for the lists, not for a hidden field. The two lists do check the fields (`fieldIds` in `buying-needs-source.ts`). I did not follow whether the button checks them too; if not, somebody kept from the pack size could read it in the button's words. The number is never smaller.
4. The sentence for the approver and the record do not say that whoever may not read stock movements loses the WHOLE list "What to order" once use is counted, though they had it before. That is as ordered, but the company should read it before it says yes.
5. "Too little history" also covers a new item that sells fast: 20 days old, 10 a day, a period of 30 days gives use 0. It is said openly, as the order allows.

## Worked examples

7 delivery days unless said. "Right" = the code gives it too.

| Case | By hand | Code |
|---|---|---|
| 3 a day, 5 spare, packs of 10, 8 there, 10 on day 9 | 21 + 5 - 8 = 18, so 20 | right |
| the same, 12 promised by day 7 | 21 counts: 18, so 20 | right |
| the same, 30 promised by day 7 | 30 + 5 - 8 = 27, so 30 | right |
| 26 there, 10 on day 9, 31 promised on day 30 | 31 + 5 - 26 - 10 = 0 | right |
| the same, promised on day 8, before the ten come | 31 + 5 - 26 = 10 | right |
| 8 there, 10 on day 9, 40 promised on day 10 | 40 + 5 - 8 - 10 = 27: 18 now, 9 later | right |
| 37.5 used in 30 days, 4 delivery days, 0.75 spare, 2.5 there, packs of 2.5 | 5 + 0.75 - 2.5 = 3.25, so 5 | right |
| 18 needed, smallest order 25, packs of 10 | 25, then whole packs: 30 | right |
| never moved, 5 spare, nothing there, packs of 10 | use not known, 5, so 10 | right |
| 5 below nothing on the shelf, 3 a day, 5 spare | 5 + 21 + 5 = 31 | right |
| made: 18 missing, batches of 10, 2 parts each | 20 made, 40 parts | right |
| two drafts at once, 15 and 3, 18 needed | 0 | right |
| a line of 20, 5 arrived: 5 in stock, 15 on the way | counted once each | right |
| item bought and made, 20 on a job | 0 | **20 on "What to order" (B2)** |
| own order with a slower item on it | 0 | **20 (B1)** |

## What I looked for and found in order

- **Used**: only the roles shipment, issue and return count. A correction of a shipment is posted as a shipment with the opposite sign, so a voided one cancels itself, on the day of the voiding. Moves, counts, corrections, adjustments and returns to a supplier have roles of their own and stay out. Days are the company's own, from its own midnight, and today is left out at the end.
- **Rights and companies**: list denied or only own records gives "withheld", on the movements, the sizes and the spare. Use, sizes and spare are read for one company; a spare on the shared item is shared, as it should be.
- **Stored design**: one optional key, taken off without a trace; without it the engine gives the same figures (each changed line of `made-plan.ts` falls back to the old sum). An older reader is refused by the new number. Two rows that disagree round nothing and are named; of two spare amounts the larger counts.
- **Rule zero**: kept. It widens the existing change, any record type a company builds can hold the numbers, and no type is named. The words are plain.

## The 18 to 20 seconds of the two stock lists (older)

From the code, not measured:
- **Which query**: the list statement in `module-runtime-interpreter.ts` (`listFiguresFromSql` from line 24184, `listSharedRecords`). Its figures are sub-queries run once FOR EACH item: on hand, usable, reserved, on order, promised. "To buy" and "Shortage" keep rows by a figure, so all 10,000 items must be worked out before one row can be left out.
- **Missing index**: each sub-query finds its rows by `item::text = record_id::text` (line 24194). I found no index on the item column of the stock balances or of the built-in order lines. Links a company adds do have one, but the change to text keeps PostgreSQL from using it; the join to the place does the same (`figureParentJoinSql`). So each item reads a whole table again: 10,000 times 10,000 rows. This fits the record's own figure: 115 ms for 100 items is about 11 seconds for 10,000.
- **Repeated read**: `listRows` (`buying-needs.ts:181`) asks 100 rows at a time, and every page that is not the only one runs the whole statement twice, once for the rows and once for the count. With several hundred short items this multiplies the time.
- **Smallest general cure**: let the compiler add an index on tenant, environment, company and the matched column for every table a list figure adds up, and compare a link as the id it is, not as text. That helps every list with figures. If it is not enough, add each figure up once for all items (grouped by item) and join it, and count only on the first page. Measure with EXPLAIN on the 10,000 items first.

## Tests and controls

- The unit tests are worked by hand and prove the arithmetic. The five new controls, by reading, break what they name.
- Not proven, only true by reading: that a return, a voided shipment, a move and a count stay out of use (the PostgreSQL test only takes goods), and the edge of the company's day. One step with a return of 30 out of 90, a move and a count would prove it.
- "Withheld" is proven only with made-up answers in a unit test, not with a real person who may not read movements, through the page.
- B1 and B2 are both cases where the test world is too simple: one delivery time, and the made item asked only on the plan.

## For the join

- No migration, no right. The page reader 291 is provisional. The branch stands on an older BATCH-286, so it must be brought up to date.
- The cures touch `buying-needs.ts`, `buying-figures.ts` and perhaps `buying-orders.ts`; the arithmetic stays. Re-run `buy-enough`, `buying-orders`, `-clicks`, `-counting`, `made-plan` and `made-plan-clicks`. The next read needs only B1 and B2.
