Verdict: REVISE
c63612536c53b9610b2c1f490673b2ffc68fb8fc

Read of SHOP-PLAN-3 (b20d36da9c..c63612536c) by git, against its charter on claude/lane-briefs. No suite was run. One SELECT on an empty PostgreSQL 16 settled must 1.

Two musts, both small. The rest of the work holds.

## Musts
1. **One mistyped number stops the whole plan, for every company that shares it.** `stillStanding` (module-runtime-interpreter.ts, `d.recorded_at > to_timestamp($4::numeric - $5::numeric * 3600)`) puts the longest "hours it stands" of all done work into a timestamp, uncut. From about 59 million hours on, PostgreSQL answers "timestamp out of range" (seen: 58,000,000 passes, 5,901,234,123,457, a bar code scanned into the field, fails). The page then has no plan and no reason, on every plan that shares the kind of place. The record may be old, done, and of another company, so the reader can neither see nor mend it. `hoursToSeconds` already caps such numbers for this reason; the SQL does not.
   *Cure:* cap the hours in the SQL as well (for instance `least(hours, 1000000)`, more than a hundred years), and a test on PostgreSQL: done work with 5901234123457 hours, the plan still comes. A negative number must go on meaning none.
2. **A place can be given twice by night, and nobody is told.** Work laid by the plan takes a machine or place only in the hours in which it is worked on (`reserve`, `take`: `round` loses just those stretches). Between two shifts the same place counts as empty for what "stands only after it". Example: one place P, for one at a time. A needs P for 12 hours: Monday 08:00 to 16:00 and Tuesday 08:00 to 12:00. B ends elsewhere on Monday at 16:00 and stands at P afterwards for 16 hours: the plan puts B there from Monday 16:00 to Tuesday 08:00, while A lies in it half done. The other way round too: B stands there first, and A is laid around it. It needs one record that is worked at by some and only stood at by others; that is ordinary where machines and places are one type. A booking of A would have counted, by night too; A in the plan does not. The charter names "a place given twice, by night too" as silent harm. The 1,000 shops cannot find it: there the work is at `machine…` and the places to stand are `place…`, never one record for both, and the slow check has the same rule.
   *Cure, either:* (a) round the clock, a place that work goes back to counts as taken from the beginning to the end of its time there, in both orders, and the made-up shops let one record be both; or (b) leave the rule and say it: a sentence for the approver ("Work that goes on the next day does not hold its place by night against what only stands there") and a line under Limits in the record. (b) is enough for a part that is closed.

## Shoulds
1. A **quote** whose hours are all used takes its places before agreed work is laid (`standIdle` goes through all work, quotes too), so it can move agreed work. The charter says that such work holds its places, and also that a quote never moves agreed work. Lay such quotes after the agreed work, or say it in the record.
2. Done work in a place that the page did not load (no open work names it, and it is beyond the listed ones) reads "–, until ..." under "Done, and still in its place". Load the places of done work too, or leave the line out.
3. `awaitedBySeveral` counts links to done work whose time may still matter among the 20,000; the sentence says "open work waits for other work". Harmless; right words at the next touch.

## What was looked at and holds
- **RULE ZERO:** the plan block widened, on any type that can have a plan; no trade, type or page named in an engine. Two trades in the tests, unknown to the code.
- **Loops:** all kinds of link are in one search for circles, a quote that goes into agreed work is left out of it, and every refused start moves strictly forward. Steps are counted, over the limit there is no plan and a sentence.
- **One plan of the days:** `planWork` with `timedPlacer` alone; list, days and "Use these dates" read the same answer.
- **Clocks and closed days:** waiting and standing are counted in moments, days cut by the zone's own midnights; New York on 1 November is proven.
- **Done:** the last move from not done into done, else the first record; a second done stage does not start it again. What is not known begins now, never long ago.
- **Rights:** the list is asked for by itself; without it, or with a hidden piece, only "other work": no name, number, moment or mark. The link "goes into" is asked with the page, as the older link is. Done work of another company is told as other work.
- **Closed:** the four words in `staff_member_closed_part`, `staff_part_waits` and `onNoForm`, alone and in a set.
- **Migration against record:** two functions changed in place and one index; no table, login, right or role. The record's list is complete.
- **Time taken:** the measures of the record stand for 1,000 jobs with links, 200 with places, 100,000 old ones; I did not repeat them. 1,000 jobs with places afterwards were not measured; the count of steps bounds them.

## For the joiner (seen with git merge-tree)
- **Trap without a conflict: `test/helpers/last-function-text.ts`.** BATCH-303 taught the same file to read changes in place, in more forms. Git joins the two texts silently. This piece's reader then takes its own block as the newest text of the function, laid on the last whole one (0470), and the rows of 0472 to 0486 in between are passed over. Take the text of BATCH-303 whole and drop this piece's; it can read this migration.
- Conflicts with BATCH-301 (a7c40bb549) and BATCH-298: ci.yml, db/schema.snapshot.json, package.json, staff-review-kinds.ts, run-matrix.sh, reachability-producers.ts, unit-part-seconds.json. With BATCH-303 also add-work-plan.ts (its guidance was shortened there: keep the short words, add the new choices, look at the size of the assistant's first call), staff-kind-fields.json, closed-parts-kept.test.ts, line-host.test.ts.
- Migration 0447 gets a number after the last one that states or changes `staff_member_closed_part` and `staff_part_waits` (in BATCH-303 up to 0486). It changes both in place and stops if its line is not there exactly once.
- Reader 322 is taken in the family of pages (ROW_PAPER_SURFACE_READER); up to 326 are gone in BATCH-303. PostgreSQL parts 910 to 912 are taken as well (953 is the last there).
- Take the schema picture again after the join.

## The owner's list
Nothing new to decide. All stays closed until its own yes: waiting for several, time that must pass, a place to stand. No new right.
