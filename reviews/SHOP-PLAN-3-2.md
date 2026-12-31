Verdict: ACCEPT
8423fa9675454c1a4757e03943325072c1ba67d9

Second read of SHOP-PLAN-3: only c63612536c..8423fa9675, by git. No suite was run; what passed is what the record says. The merge of BATCH-301 (a7c40bb549) was looked at where it was settled by hand, not as a read of BATCH-301.

No musts, no shoulds. Both musts of the first read are cured.

## The two musts
1. **A mistyped number of hours: cured.** `stillStanding` cuts the hours at 1,000,000 inside `to_timestamp`, and the arithmetic cuts them in the same way (`passingSeconds`) at every place where hours stand or must pass, so the page can always name the day as well. "Within which it must start" stays uncut; it is only compared, never made into a day. Less than nothing still means none. The test on PostgreSQL types 5901234123457 on our own done work and on that of another company: the plan comes, work beside it is planned, nothing of the other company is told. The control takes the cut out and names SQLSTATE 22008, the reason it should be red for.
2. **The same place twice by night: said, the second way the first read allowed.** The approver reads it in a sentence wherever something stands in a place; it is under Limits in the record; a test holds both orders. The arithmetic is as it was.

## Did the cure break anything
- **A quote with its hours used** now takes its places when its turn comes, after agreed work. Agreed work with its hours used is still laid before everything, and is not laid twice. The slow check has the same rule, written on its own.
- **Done work in a place that is not on the page** is left out by name. Work whose place is unknown is still told, and hidden work still counts as "other work".
- **Migration** 0466 is 0447 byte for byte under a new number. Against BATCH-301 the picture of the database differs by one index and the two functions, nothing else: no table, right, role or login. All four words stay closed, alone and in a set.
- **`g16-linked-reads-s2`** was widened by three reads of the history of changes. It pins them: a stage compared, an ID or a moment returned. No older line of it was loosened.
- **`last-function-text.ts`** is the file of BATCH-303, the same blob. A new test compares the text it reads with the picture of the database.
- All 12 controls find their text exactly once.

## For the joiner (against BATCH-303 at 6ac682daec)
- **Numbers taken there:** migrations up to 0488; reader 326 (`TRY_IT_SURFACE_READER`); PostgreSQL parts 954 and 955. TIME-PRICE-1 also uses 0466 and reader 326.
- **The migration goes after every one that states `staff_member_closed_part` or `staff_part_waits` whole**, those of other pieces in the same batch too. Its two anchor lines stand exactly once in the texts of BATCH-303, so it applies there.
- **Conflicts:** ci.yml, schema.snapshot.json, package.json, run-matrix.sh, reachability-producers.ts, unit-part-seconds.json, staff-kind-fields.json, line-host.test.ts, closed-parts-kept.test.ts (keep the rows of both, and the new last test), add-work-plan.ts (keep the short words of BATCH-303, add the new choices, look at the size of the assistant's first call).
- `last-function-text.ts` no longer needs care. Take the picture of the database again.

## The owner's list
Nothing new. Everything stays closed until its own yes.
