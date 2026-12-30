Verdict: REVISE
dc600cd252f3dd5c5dc02ae3cf056c89f5266fdb

Second read of ACCRUE-1: the difference e5ab68382a..dc600cd252. Read with git only; no test was run by the reader. Paths: `read` = packages/postgres-provider/src/expected-read.ts, `action` = expected-action.ts, `post` = expected-post.ts beside it, `work` = packages/canonical-model/src/expected-work.ts, 0414 = db/migrations/0414_expected_not_here.sql.

Five of the six musts are cured. Must 1 is cured for bills that repeat and for finished work, and is still open in the third way a cost is known: a paper that says its days.

## Must

**1. A bill that says its days, taken back in a later month and entered again: December holds it twice.**
Place: `read`, `rowsOf`, the part for `rule.period`: `if (line.stood?.at(-1)?.amount === 0n) continue;` and `owedAt: (lastDay) => line.day <= lastDay ? 0n : earnedThrough(...)`. The paper that was taken back is left out, though it stood at the end of the month. The new paper looks only at its own day and does not know of the old one. The record says that what is owed is what is expected less what stands in the books on that day; here that does not hold.

Example. A bill for 1 to 31 December, 620.00, is dated and posted on 20 December. It is wrong. On 5 January it is taken back, and the right one, 650.00 for the same days, is entered with the date 5 January. December is still open.

| | December | January |
|---|---|---|
| Books without us | 620.00 | -620.00 + 650.00 = 30.00 |
| The list offers for 31 December | "Not here 650.00" | |
| Drafted and posted | 620.00 + 650.00 = **1,270.00** | -620.00 - 650.00 + 650.00 = **-620.00** |

The Post lets it through: the row is "Drafted". The row only says that the new bill "is dated later. The entry goes into this month all the same". It does not name the 620.00. The same over more months: 900.00 for December to February, dated 5 February, taken back on 3 March and entered again as 930.00: 28 February holds 900.00 and is offered 930.00 more, 1,830.00.

Nothing else catches it. A bill that repeats gives no row in December, rightly, so there is no row to hide this one; and only entries by hand are looked for beside it.

Cure: at each month-end, a paper of the same party, on the same account and in the same currency, whose days overlap, that stood at that day and was taken back since, is taken off what the new one owes there, never below 0.00. Or the row says "Look first", names it, and drafts nothing. For month-ends at which the old one did not stand, nothing changes.
Test (PostgreSQL): the example above: no row for last month, costs 620.00 and 30.00. A second one: the old bill is taken back in its own month, and 650.00 is offered. A control that leaves the cure out has to show the 1,270.00 or the row "Not here 650.00". The rule for days has one test in the database today (`expected-done`, "a paper of three months dated in the last") and none in which a paper is taken back.

## The six musts of the first read

| Must | In the code | Test and control |
|---|---|---|
| 1 Taken back later | Repeats: yes (`work`, `asOf`, `standsAt`; `read`, `booksOf` day by day). December stays 432.00 and is offered nothing, also at the Post. Finished work: yes, 1,140.00 and not 2,280.00. **Days of a paper: no, see above** | `expected-taken-back` 1 and 2, unit; `ac1-taken-back-later`, red for its own reason |
| 2 Changed after its entry | Yes: key by the record alone (`knownKey`); one that was drafted for is read whatever became of it (`worksOf`); a row for every entry that stands (`owedRows`); 0414 refuses a second take at a month-end. Earlier day, other supplier, later day, called off, archived, and hours in another currency | `expected-corrected`, `expected-lists`; `ac1-record-alone` covers the supplier. The part "the entry lost its row" has a test and no control |
| 3 Another currency | Yes: `leftOfWork` gives no amount; the row says "Look first"; with quantities on both sides 665.00 | `expected-corrected`, unit; `ac1-other-currency` |
| 4 Two lists | Yes: 1,200.00 + 900.00 = 2,100.00 | `expected-lists`; `ac1-two-lists` |
| 5 Entry by hand | Yes, in all three ways, before the review and again under the lock; "was it" counts while the entry stands: January 0.00 and not -410.00 | `expected-corrected`, `expected-taken-back`, unit; `ac1-by-hand-chosen` |
| 6 Merged supplier | Yes: papers, words and entries, and it is taken back when the merge is | `expected-merged`, `merge-points-at`; `ac1-merged-supplier` |

All 21 controls name a text that stands exactly once in its file, and tests that exist.

The fourteen shoulds are taken or named in the record. Number 10 is taken in part: the look-up of an entry uses its index now, the books are no longer read back to the first draft ever, and the aim of under 1 second is missed, which the record says.

## What was settled is forgotten: worked out by hand

`readSince` and `open_from` hold. Each draft keeps the oldest month that was still owed, worked out over all rules and before one row hides another (`openFrom`). A draft is dropped from the read only when its month is before that one and also before the 13 months (at 6 months looked at) ahead of the first open month. An entry whose month-end is open or was the last one closed is always kept.

**Over a year's end.** 410.00 is usual; December's bill stays away until 10 February (432.00); January's own is 420.00, February's own 415.00.
- December: +410.00 = 410.00.
- January: -410.00, +410.00 (December still owed at 31 January), +420.00 = 420.00.
- February: -410.00, +432.00, +415.00 = 437.00.
- Together 1,267.00 = 432.00 + 420.00 + 415.00. No cost twice, none lost, each entry has its way back, and closing December changes nothing in it. If the company drafts nothing for more than a year, the last draft still says December, so it is offered on.

**Over a corrected bill of finished work.** 1,140.00 finished and billed in December; taken back on 5 January; entered again on that day as 1,080.00.
- December 1,140.00, and nothing is offered.
- January -1,140.00 + 1,080.00 = -60.00; the row offers 60.00 and says how to end it. Said: 1,080.00 together, which is right.

**The same bill by its days:** wrong, the must above.

An old settled bill that is taken back long after stays unsaid; the record names it.

## Posting, rights, companies, RULE ZERO

- Nothing posts by itself. Every draft is asked of the person; the Post asks again; "Reverse on" has to be the day after.
- No function got wider for a login. By the schema snapshot: one new inside function (`expected_journal`), nobody may call it but the owner of the database; `expected_entry` and `expected_take` have one more argument. `expected_read` tells two more things, both in the record: entries that were turned back with their day, and the usual currency. Whoever gets them may read the journals already.
- The links from a line to its order and from there to the supplier are asked now, and so are the currency and the stage of the bill.
- Another company: every read is held to the company; the name of a supplier that stayed comes from a list that is asked whole.
- RULE ZERO: kept. No type, trade or page is known by name; the tests use types they make up; a company builds and changes the rules in Customize.

## Should

1. **"It does not come any more" on finished work also takes away the month before.** `read`, `rowsOfKnown`, `ALL_MONTHS`: the word counts for every month-end. Work of 1,140.00 finished in December, billed whole in January at 1,080.00, December open and not drafted. On 1 February the list shows 1,140.00 at 31 December and 60.00 at 31 January, and the January row tells the person to say "It does not come any more". Said there first, December's 1,140.00 goes from the list, and a draft made for it can no longer be posted. The same with a bill in another currency. An entry that is posted stays. Let the word count from the month-end it was said at, or say in the review what it takes away. Test: said on the January row, December is still offered.
2. **A bill older than the months that are read, taken back now, counts as a credit.** `booksOf` sees only its way back. 432.00 of fourteen months ago, taken back in November: November counts as 410.00 - 432.00 = -22.00, and the average becomes 338.00 in place of 410.00. Leave out a record whose first line in the window takes a paper back. For finished work the same window makes such a bill stand from the day it was taken back on (`t.stands` is "not 0.00").
3. A list that asks only some of the rules knows only their drafts (`ours` in `rowsOf`): an entry made for another rule is then called "an entry by hand" and the row says "Look first". The press reads all rules and is right. Read all takes for `ours`.
4. A control for "the entry lost its row" (must 2, moved later, called off, archived: 1,140.00 would stand unseen).

## The record

True where it was checked, the list of functions and the limits among them. Two things to set right: the line of must 1 ("the books are read day by day") has to say that it does not hold yet for a paper that says its days; and "For the joiner" leaves out the numbers of the tests.

## Notes for the joiner

- The four new tests are 867 to 870. All four are taken on `main` (up to 872), and other open branches go to 879. New numbers in `package.json`, `scripts/run-matrix.sh`, `.github/workflows/ci.yml` and the first line of each file.
- 0414 is taken on `main` (up to 0415), and open branches go to 0424. 0412_books_marks from its base needs a number too, before this one: `booksOf` reads the lines of the books by it.
- Reader 297 has to go above the highest of `main`.
- `review` of the one document post is filled here. If another piece fills it, both have to be asked.
- Tables of rows that others write as well: `step-catalog.ts`, `merge-points-at.test.ts`, `record-names.test.ts` (now 3 reads in `expected-read.ts`), the schema snapshot. Make the snapshot again after the join.
