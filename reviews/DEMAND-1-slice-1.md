Verdict: REVISE
2c0bd9cc75d476d4899d2103830789b1866aa0bd

Read by git only; nothing was run for this review. Three musts, each small. The rest is well built.

## Musts
**M1. A part is ordered too late where a company sets up expected numbers alone** (no spare amount, no past use). `planItem` in `buying-figures.ts` hands a thing its `enough` only when it has a spare amount, use or a number of its own. A part has none of them, so in `made-plan.ts` its `today` and `reach` are empty, and every need marked "further ahead" is dropped without a word.
Example (the lane's own, `longer`): frames take 21 days, rods 7, three rods a frame, 20 rods there. The unit test says 37 rods, but it gives the part `enough: enough({})` by hand. Through the pages this company gets 7; the 30 rods for next week's frames are ordered a week late. Goods that arrive too late for such a part also count as there.
No PostgreSQL test sees it: `expected-need` uses rods of 0 days in a design that counts use; `expected-need-real` (`expectedAlone`) has no look-ahead.
Cure: where the design expects numbers, every thing goes by its own day. Test: `expectedAlone`, rods of 7 days, through "What to order": 37.

**M2. An overdue job eats the number of every new week** (own decision 2, only where the numbers stand for everything that goes out). A job's parts whose day is past are given today as their day, so they use up the running week, and the next one again, as long as the job stays open.
Example: 40 rods expected a week; a job that needs 30 should have begun three weeks ago and is still open. Wanted this week: 40. Right: 30 + 40 = 70. It is short by 30 each week. For orders without a day this was ruled out already.
The lane's reason (opening a draft must not order more) is good and is kept by another rule: such a job uses up the week in which it was WRITTEN, draft and open alike, read as for orders without a day. Tests: written three weeks ago: 70; written today with a start in the past: 40, before and after it is opened.

**M3. The limit of 1,000,000 rows is no limit.** 104,000 rows cost 279 MB. By that measure 400,000 rows are over 1 GB for ONE opening, and five people at 104,000 rows about 1.4 GB. One company can slow or stop the server for all.
Ruling: a named limit is enough, no streaming now. At most 120,000 rows for the list by week or month, counted before the rows are made (things times weeks ahead), refused in words: "Open it from one thing, or look fewer weeks ahead". Opening from one thing must work above the limit. Cheap saving: the same long "Why" stands on all 52 rows of a thing; keep it once. The list by thing (8 MB) is fine.
Several openings at once stay possible below the limit: measure one opening again after the saving and write it in the record.

## 1. The seven rulings
1. Orders eat with whole lines, open and finished, on the plan's day; without a day only in the time they were written: as meant. For jobs see M2.
2. Use beside numbers: 41, not 25: as meant.
3. A month laid over its days: 10 + 22.5: as meant.
4. Further ahead: right in the engine (9 short, order now, 7 rods, also through the pages); lost for parts in M1.
5. Rights before every other answer, and the approver reads who loses the lists: as meant.
6. Whose number it is, the newest counts, the press under a lock: as meant.
7. Belongs to slice 3; nothing is offered yet.

## 2. Ordered twice, or not at all
- Right: moved to another week, cancelled after, partly delivered, delivered early or late, a number kept again (the newest, never the sum), two presses at once, a set kept in stock and made from parts.
- Small: an order closed after part delivery and written again for the rest eats twice (20 ordered, 14 came, 6 again: 26). Two named types where one is made from the other (order and slip) eat twice: say so in the set-up.
- Small: a set that is NOT kept in stock gets no order for its parts, and "What to order" does not say it. Say it on the list of what is likely.

## 3. "Without the change every figure is as before"
True by reading: no real lines, no times, the same sums. Older test files are unchanged (one helper was changed) and green by the lane's record. But it is said, not proved: the test "taken off" looks only whether one item is absent. Cheap proof, advised: "What to order" and the plan of one company, whole answer before the change and after taking it off, equal.

## 4. Own decisions
1. This week is the first of the weeks ahead: KEEP. In week 10 the 52nd week ahead is week 9 of next year, and looks back at a week that is over.
2. Overdue jobs use up this week: CHANGE, see M2 (70, not 40).
3. Without delivery days only the running week or month: KEEP. 10 expected a week, no days given: 10, and the sum says so.
4. One record type for a kind of thing, week never becomes month: KEEP. Small: it can be got round by taking the change off and setting it up again on the same type; 90 kept for a month is then read as 90 a week. Tell the approver that records already there count from now on, each for one week (or month).

## 5. Rights
Part of the past, a hidden counted field, own records only: withheld, and said. Another company: kept out in every read. The assistant is held to the same rights; a number it drafts counts as a person's. Right.
Small: a hidden quantity or day of the ORDERS that eat is not asked for, and the sum tells "14 really ordered". Add these fields to what the answer rests on. Small: the approver reads which stages are left out of the past, not which are left out of the orders; a quote that was sent eats unless its stage is ticked.

## 6. Load
See M3. "What to order" with 2,000 numbers (3.5 s to 4.1 s) is fine.

## 7. Rule zero, controls, closed
- Rule zero kept: no type or page is known by name, the proof uses made-up types, and a company can build all of it in Customize.
- Closed until its own review of opening: yes, `declareExpectedNeed` is on the closed list.
- 13 controls, each on a line of its own, red by the lane's record. `be-jobs-not-seen` was pointed anew and not run: run that one. M1 and M2 each need a control.
