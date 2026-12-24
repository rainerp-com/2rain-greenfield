Verdict: REVISE
eda05f2fcf189305a3ca776a42803f27fdfe639b

Round 1, by reading only. Base 088454c48 (origin/packet/BATCH-263). One blocking point: a sentence about money that the approver reads can be false. The two parts themselves are built correctly.

## Blocking
B1. The approver is told what a month costs from the schedule alone, and for some plans it is the opposite of what is billed.
packages/customization/src/render.ts:623 adds the whole CALENDAR_MONTH_WORDS to every time component whose schedule is calendarMonth at minute 0. That text also speaks about price: "a price per month still runs from the day it begins to the same date of the next month ... and a started month is charged whole", and "each bill ends at midnight at the start of the first day of a month". Nothing looks at `partial`, `combination`, `partialTime`, `pricingWindow` or `orWhen`. The owner's form always drafts the plain kind, so the form is right. The assistant's addRatePlanVersion takes the full schema, and the same guidance text offers prorate and ladder beside the new calendar month advice.
 a) Pro rata. "Bill us at the end of each month, part months by the day": {month: 1,000.00}, partial {month: "prorate"} (or combination prorate), calendarMonth. 1 January 00:00 to 16 March 00:00: cover.ts `prorates`/`fill` charge 1,000.00 + 1,000.00 + 15/31 of 1,000.00 = 2,483.87. The approver reads that a started month is charged whole, so 3,000.00. The rest of the text does not correct it: it names only "Tail policy", never `partial` or `combination`.
 b) A window of four weeks beside a month price. This is the repository's own correct answer for eval case B01 (test/postgres/build-eval-rate-plans.test.ts, draft B01). Each 28 days are priced on their own. Day 100.00, month 1,000.00, 1 to 31 January: 1,000.00 for 28 days, then 2 days at 100.00 = 1,200.00. The approver reads that the month price runs to 1 February, so 1,000.00.
 c) calendarMonth with orWhen priceReached is admitted (two prices, serviceTerm). PRICE_REACHED_WORDS then says a period can be billed before it ends, and the next sentence says each bill ends on the first of a month.
Before this packet the approver read none of this, so the false sentence is new. The record says that plans of today gain the sentence as well.
Fix: split the text. The cut ("bills end at midnight on the first") may follow the schedule, except beside orWhen, where it needs its own wording. The cost part is said only when it is true: whole started periods, best price, and for the month sentence a month price in a window that is not fourWeek. The assistant's instruction should say the cost part only for that kind too.
Test: renderReleaseDiff for a), b) and c) must not hold the cost sentence, and for the form's plan must; one control that drops the condition. test/unit/rate-card.test.ts covers only the form's plan.

## Worked by hand, the form's plans
- 1,000.00 a month, 10 February 09:00 to 25 March 09:00: at 1 March one month started, 1,000.00; at the end the second began on 10 March, 2,000.00 less 1,000.00 = 1,000.00. Two bills, 2,000.00. Agrees with occurrences.ts.
- 31 January 09:00 to 28 February 09:00: 1,000.00 on 1 February, then nothing. One hour more: 1,000.00 again. Agrees.
- Part of a month, day 90, week 330, 28 days 840, 20 June to 12 July: 11 started days, two weeks 660.00; 22 days, 840.00 less 660.00 = 180.00. Agrees.
- The drafted schedule {calendarMonth, 0} is what the engine cuts by. A start on the first at midnight makes no empty bill.

## Holds
- Older designs: nothing is rewritten. matchesPriceRule compares the exact schedule, so calendarMonth at another minute is still not taken for the form's rule and stays as it is. The usual choice of the form is unchanged.
- The reason sits on the one move. requireConditionsMet runs after the move's UPDATE, under its row lock, in the one writer; the approval rehearsal asks too. Page, board, linked step, request and assistant go through it; empty and spaces are refused and roll back. An import or a workflow has no other door: the writer is the same and the compiler refuses a condition on a move no person confirms.
- "Expire" goes without a reason on purpose, and form, approver and assistant all say so.
- The reason is a field of the record: kept, shown on its page, its change in the audit.
- Rung 202 stops an older runtime; a rollback to a release without the rule works. No migration, grant, right, account or tax. Tenant and environment are in the query.
- The assistant can draft both, from listed fields only, and can not add a warning.
- Controls: all 7 mutated texts stand exactly once at the head, each kill is named and is caused by the mutation. The repointed evidence-download-unbounded keeps its meaning. The split CI download covers every last-but-one character once.

## Small points, not blocking
1. Invisible characters (a zero-width space) count as a reason in record-facts.ts `textFact`. Whether a non-breaking space does depends on the database locale; not settled by reading. Ask for a visible character.
2. If the stage reached is not locked, the reason can be emptied after the action. The form should say so, or the record list it.
3. The caller's note says the engine had both. It had the calendar month; `textGiven` is new engine code with a new rung, so it needs the full run.
4. writableIn asks for any edit of the record in that stage, not for one that can write this field. A dead end at worst, never a skipped reason.
5. "Tail policy undefined" and the silence about `partial` and `combination` in the approver's text are older than this packet, but they are why a) can not be noticed.

## Join notes
Rung 202, shards 302 and 303, .github/workflows/ci.yml (hand edit, two downloads for group 2), package.json, run-matrix.sh, line-host.test.ts (pinned rungs), block-pairs.ts. BATCH-263 moved on since the base in step-actions.ts, surface-composition.ts and surface-runtime.ts; this packet does not touch them. The record's claim names head 24f29b958, not eda05f2fc.

## Not verified
No test, control or digest was run. The release digests in the record, the 560 generated hires and the browser journey are the lane's own results. No design read was found for this packet.
