Verdict: ACCEPT
f99393592ce5ed5ceedf5960ca0104c3f6395517

Third read of ACCRUE-1: the difference dc600cd252..f99393592c. Read with git only; no test was run by the reader. `read` = packages/postgres-provider/src/expected-read.ts, `action` = expected-action.ts beside it, `work` = packages/canonical-model/src/expected-work.ts. No migration, function, right or snapshot changed.

## Musts

None. The must of the second read is cured as it was ruled (`work`, `owedBeside`; `read`, `rowsOf`, `stated`):
- Papers are compared by party (merged ones as the one that stayed), account and currency. An old one counts only if it stood at that month-end and stands no more.
- Exactly one, for the same days: what it left there is taken off, never below 0.00, and the row names it with its amount.
- More than one old one, more than one new one, or days that overlap in part: "Look first", each old one named with its amount, and the draft is refused. A second new one is more than the ruling asks, and right: it cannot be known which of the two stands for the old one.

**The question the record puts: 30.00 is right.** The ruling, and the table of my second read, asked for "no row for December" as well as "taken off, never below 0.00". Those do not meet: 650.00 - 620.00 = 30.00. December did cost 650.00, so the row "Not here 30.00" is the correct one. Keep the rule as it is built.

### Worked out by hand

| Case | At the month-end | Books after all that is offered |
|---|---|---|
| 620.00 of 20 December, taken back on 5 January, entered as 650.00 | 650.00 - 620.00 = 30.00 | December 620.00 + 30.00 = 650.00; January -620.00 - 30.00 + 650.00 = 0.00. Not posted: 620.00 and 30.00 |
| The same, entered as 600.00 | below zero, so no row | December 620.00; January -620.00 + 600.00 = -20.00; together 600.00 |
| December to February (90 days), 900.00 dated 5 February, taken back on 3 March, entered as 930.00, all three months open | December 930.00 x 31/90 = 320.33; January x 62/90 = 640.66; February 930.00 - 900.00 = 30.00 | December 320.33; January -320.33 + 640.66 = 320.33; February -640.66 + 900.00 + 30.00 = 289.34; March -900.00 - 30.00 + 930.00 = 0.00; together 930.00 |
| Two old ones, 620.00 and 610.00, both taken back on 5 January, one new one of 650.00 | "Look first", nothing drafted | December 1,230.00, as the ledger has it; January -1,230.00 + 650.00 = -580.00; together 650.00 |
| 620.00 taken back in December itself, entered as 650.00 in January | nothing stood, so 650.00 | December 0.00 + 650.00; January -650.00 + 650.00 = 0.00 |
| Corrected twice: 620.00, then 650.00 of 5 January, then 655.00 of 3 February | December 655.00 - 620.00 = 35.00; January 655.00 - 650.00 = 5.00 | December 655.00; January 0.00; February 0.00 |

Each month-end takes off only the paper that stood there, so none is taken off twice.

### Tests and controls

The first five cases are tests on PostgreSQL (`expected-taken-back`, `expected-done`) and in `expected-work`. `ac1-entered-again` drafts and posts what is offered without the cure and shows 127000, so it is red for its own reason. `ac1-which-one` covers "Look first", and `ac1-older-bill` a bill from before the months that are read. All 26 controls name a text that stands exactly once in its file. The sixth case has no test and needs none.

## Has another rule the same hole?

What the record says is true, by the code.
- **Finished work:** no, while both bills name the same record. Yes, where the work itself was archived and entered again: the old bill names the old record, so the new one is owed in full. 1,140.00 of December would be offered beside the bill of 1,140.00 that stood: 2,280.00. The same where the first bill never named the work.
- **Hours:** yes. `paidThrough` leaves out a record that is archived or called off today. Pay of 1,200.00 up to 31 December, whose record is archived on 5 January and entered again with a day in January: December is offered 1,200.00 again. If the new record says the old day in the books, there is no hole; the record could say that. A person closes it with "Paid up to".

Both are named as not cured and as needing an order, which is what the ruling asked. They want one before a company uses these two rules.

## The four shoulds of the second read

1. **"It does not come any more": done.** It counts from the month-end it was said at, and "does not come for" is that one month-end. The review says that earlier ones stay. December 1,140.00 stays when 60.00 of January is said away. Test and control `ac1-said-here`.
2. **Old bill taken back now: done,** in all three ways. No credit in the average (410.00 and not 338.00), and for finished work it stood until it was taken back. Test and control.
3. **Drafts of other rules: done.** The drafts of every rule are read to know ours; the words and drafts of a rule that was not asked for go no further, so a person without that right learns nothing. Test.
4. **Control for the lost row: done** (`ac1-lost-row`, three tests).

## Should

None of these holds the piece up.

1. **Our own entry for the old bill, and the new bill beside it.** A bill for December comes on 5 January (620.00), and the entry for 31 December is posted. On 20 January the bill is taken back and entered as 650.00. December is still open. The list shows "Twice in this month 620.00" and "Not here 650.00". Press both and December is 650.00. Press only the second and it is 1,270.00, with the first row still asking for its opposite. The record names this limit. Better: while an entry for a paper of the same party, account and days that was taken back still stands, the new row says "Look first" and names that entry.
2. **An old bill that said no days.** 620.00 of 20 December without its days, taken back on 5 January and entered as 650.00 with them, so dated January: December is offered 650.00 beside 620.00. It is outside the ruling and named as a limit. The row could at least name a bill of the same party, account and currency that stood there and was taken back since.
3. "It is expected again", pressed on a later row, also takes back a "does not come any more" that was said at an earlier month-end, and the earlier rows come back. The review does not say so. It loses nothing.

## Anything new that is wrong

Nothing found. Every draft still waits for a person and is asked again at the Post; "Look first" cannot be drafted, and a draft made before is refused there. No right got wider, no other company is read, and no type or trade is known by name.

## Notes for the joiner

- Tests 867 to 870 are taken on `main`, and other open branches go to 879. The record says so now.
- 0414 and `0412_books_marks` need new numbers, 0412 first: the read of the books rests on it, and since this round also on its column `takes_back`.
- Reader 297 has to go above the highest of `main`. `review` of the one document post is filled here.
- `main` is not merged in. After the join, make the schema snapshot again and run the eleven `expected*` files on PostgreSQL: `booksOf` rests on `ledger_source_lines`, which another piece may have written again.
- The speeds of 10,000 records were measured before this round; only the changed statement was timed again. The aim of under 1 second is still missed, and said.
