Verdict: REVISE
9bc28ba5a2380e1693ee0c83403c39b392563664

Read of ACCRUE-2: the difference f99393592c..9bc28ba5a2. Read with git only; no test was run by the reader. `read` = packages/postgres-provider/src/expected-read.ts, `action` = expected-action.ts beside it, `work` = packages/canonical-model/src/expected-work.ts.

Four of the five points are cured. In the second, hours, the cure guesses, and it can hide a cost that is owed.

## Must

**1. A pay record whose wrong day in the books is corrected: December's 1,200.00 is taken away without a word.**
Place: `work`, `paidBefore`, the answer `sure`; `read`, `throughAt`: `oldAt(...).sure?.through ?? knownThrough(end)`.

"Sure" is said when one record was archived after the month-end, and exactly one of today goes up to the same day and says a *later* day in the books. But that later day is the only thing that differs. If the new record said the old day, it would count for December by itself. So two stories look exactly alike:
- the pay stood in the books on 31 December, was taken back there, and was booked again on 5 January: nothing is owed at 31 December;
- the pay was booked on 5 January, somebody typed 31 December by mistake, and corrects it by archiving and entering again: 1,200.00 is owed at 31 December.

The program does not look at the books for this. It goes by a record that a person has withdrawn. For finished work it is different: there a bill in the books proves it.

Example, 40 hours at 30.00, December open:

| | What the list says | December |
|---|---|---|
| Nothing drafted yet | no row at all, so nothing to press and nothing to say | 0.00 where 1,200.00 is owed |
| Our entry of 1,200.00 is posted, and right | "Twice in this month 1200.00", draft the opposite | 1,200.00 - 1,200.00 = 0.00 if the person follows it |

"Was never paid" and "Paid up to" are both said on a row, and in the first case there is none. Two real pay records that look alike, for two groups of people paid up to the same day, one booked in December and archived later, the other booked in January, come out the same way.

My own third read called this a hole and gave only the first story. The ruling covers the second: "when it cannot be known, Look first".

Cure: leave out `sure`. Where a record that counted at the month-end was archived later, the row says "Look first" and names the old one and, if there is one, the new one, each with its day in the books. December is still not offered 1,200.00 a second time, as the order asks. Both ways out exist. The label "was never paid" does not fit the second story; "was not in the books on 31 December" fits both.
Test (PostgreSQL): the last part of the new test in `expected-hours` has to end at "Look first -" and not at an empty list; after the person says that it was not in the books, "Not here 1200.00"; after "Paid up to" 31 December, no row. A second one with our own entry posted: the row must not only say to draft the opposite. `ac2-pay-again` then has to break "Look first" and show 1200.00.

## The five points

| Point | In the code | Test and control |
|---|---|---|
| 1 Finished work entered again | Cured. Same day and name, one old and one new: what the old bill left is taken off. The proof is a bill that stood in the books | `expected-done`; `ac2-work-again` posts what is offered and shows 228000; `ac2-never-guess` |
| 1 First bill never named the work | Cured. Taken back, just as much, and a later bill names the work: taken off. Any other: "Look first" | `expected-done`, the same two |
| 2 Hours | Not offered twice, but guessed: the must | `expected-hours`, `ac2-pay-again` |
| 3 Our own entry still stands | Cured for papers with days and for finished work. The draft is refused, also at the Post | `expected-taken-back`, `expected-done`; `ac2-entry-stands` |
| 4 Old bill without days | Named with day and amount, on the row and in the review | `expected-taken-back`; `ac2-no-days` |
| 5 "It is expected again" | Says before the press what else it takes back, whichever of the two was said first | `expected-corrected`; `ac2-takes-back-more` |

Worked out by hand:
- Work of 1,140.00, its bill of 20 December stands, the record made anew: 1,140.00 - 1,140.00 = 0.00, no row; December 1,140.00. With an hour more: 1,235.00 - 1,140.00 = 95.00. If the old bill took only 500.00: 640.00 is left.
- The first bill named no work, was taken back on 5 January and entered again with the name: December 1,140.00 stood, 0.00 offered; January -1,140.00 + 1,140.00 = 0.00.
- Our entry of 620.00 for a bill taken back on 20 January, the new one of 650.00: "Look first"; opposite, 620.00 - 620.00 = 0.00; then 650.00 is offered; December 650.00 and not 1,270.00.

All 33 controls name a text that stands exactly once, and tests that exist.

## Should

1. **One small bill without a work's name stops all open work of its supplier.** `read`, `stoodBefore`: a nameless bill that was taken back is asked about for any amount. 62.00 of 20 December, taken back on 8 January; forty jobs of that supplier with posted entries for December: all forty turn from "Posted for now" to "Twice in this month", with the button for the opposite. The words in the row are right, the state is not, and each needs its own press. Keep "Posted for now" with the words beside it where the only reason is something unsure; and let one answer about the bill count for all work of that supplier.
2. **A job that was called off is asked about for ever.** The day it was called off is not kept, so it is compared with work that was finished long after. A supplier whose jobs all have one name, one of them called off with its bill still standing: each new job is "Look first" once. A person can say "something else", and that is kept. Compare the name or amount alone only within the same month or the next.
3. **What is taken off whole leaves no trace.** Two real jobs of one supplier, one day, one name, 1,140.00 each; the billed one is called off later while its bill stands: the other one gives no row, and nobody can say that it is something else. The record names the limit. Show such a row under "Everything", with its reason and that answer.
4. A bill with two cost accounts that was booked and taken back on one day: `nowhere` is kept by record alone, so the entry for one of the two accounts is not found, and the new bill is offered beside it. Keep it by record and account.
5. The limits could name that a day in the books which is changed on the pay record itself, not entered again, changes December too. That is right, but a person should read it.

## What a person may not see

Nothing found. A row or a refusal names old records, bills, pay records and our own entries. All come from lists that the rule asks whole before anything is read, and from the journal. Who may not read one of them is shown nothing, and the Post says the same neutral words.

The link "whose bill is it" is new in the rule of finished work. It gives nobody more: whoever lacks it sees the list no longer. I read it as no new right and no wider look; the record says it to the owner.

## Anything new

No migration, function, table, login or right in the database is new; the record says so and it is true. What a person says is kept with the word `apart`, which was there. RULE ZERO is kept: no type is known by name. `read` reads one statement more for finished work, and all archived and called-off work of the window; the speed was not measured, which the record says.

## Notes for the joiner

- **Two pieces have the same names now, and this is the hardest part of the join.** `main` (f8fca1f721) has brought another engine since: expected numbers of what is likely to come. Both have the files `packages/canonical-model/src/expected-source.ts` and `packages/postgres-provider/src/expected-read.ts`, with nothing in common, and both export `EXPECTED_PROVIDER` as `northstar.expected`. Git will show two whole files in conflict; taking either one loses an engine. With one provider name for both, the reader of one would also stand for the other. Give this piece other file names and another provider name before the join: nothing of it is installed, so no company holds the old one. Then the names of its source, parts, columns and states, the texts of the controls and `record-names.test.ts` change with it.
- `main` also uses the lock key `northstar.expected:`. This piece's lock has the company in its key and is another one, but a new name should reach it too.
- Migrations on `main` go up to 0419. 0414 and `0412_books_marks` of the base need new numbers, 0412 first. The highest surface reader I saw in the new files of `main` is 307; 297 has to go above the highest of all.
- Tests 867 to 870 of ACCRUE-1 are taken on `main` (up to 877). This piece adds no new file of tests on PostgreSQL.
- `ACCRUE-1.expected-red.json` is changed here: take this one, not that of ACCRUE-1 alone. `record-names.test.ts` admits four reads in `expected-read.ts`.
