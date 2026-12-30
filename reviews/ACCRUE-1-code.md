Verdict: REVISE
e5ab68382afb72eeffe641d6831f741df6144039

Read with git only; nothing was run. Base: `packet/BOOKS-ASK-1` at 3c77403a71 (accepted, left out here); merge base with main b4d5630f7b. Read: 66 files, 9,684 lines. The shape is right and the five musts of the design read are in the code. RULE ZERO holds. Six musts are left. Four of them put a cost into the same month twice or too high, and a person who trusts the row posts it.

Short names: `read` = packages/postgres-provider/src/expected-read.ts, `action` = expected-action.ts, `post` = expected-post.ts, `work` = packages/canonical-model/src/expected-work.ts, `rule` = packages/canonical-model/src/expected.ts, `0414` = db/migrations/0414_expected_not_here.sql.

## Musts

**1. A bill that is taken back in a later month is treated as if it had never stood in the first one.**
- Place: `read` 359-360 (`sum(l.net)` over all days, `HAVING sum(l.net)<>0`) for what repeats and for a paper's period; `read` 555 and 1019 (`bool_or(takes_back='yes') THEN NULL`) for finished work. The ledger dates a void on the day of the press, never on the bill's own day (`greatest(today, original.accounting_date)`: 0155 line 441, 0405 line 559).
- Harm: a bill of 432.00 stands on 20 December. On 5 January, with December still open, somebody voids it to enter it again. The books hold December +432.00, January -432.00. The list says December is "Not here" and drafts 410.00; the Post lets it through. December shows **842.00**. Right is 432.00, and nothing to offer before 31 January. For finished work: 1,140.00 + 1,140.00 = **2,280.00**.
- Cure: ask what stands at each month-end by the day of each line, the void's too. At 31 December the bill stands; at 31 January it does not, and the thing is owed again. This is the principle of the design's must 1 ("less what stands in the books by that day").
- Test (PostgreSQL): a bill of last month voided today. No row for last month, also at the Post of a draft made before. The same for finished work. A bill voided on a day in its own month does bring the row back. No test voids a bill now.

**2. Finished work that is changed after its entry can be drafted a second time, or its entry loses its row.**
- Place: `read` 1052 (the key holds the supplier and the currency), 1074-1075 (the month is that of the finish day today); `work` 432-434 (the entry is looked for under that month); `0414` 200-201 (the lock against two looks for exactly the same words and month). `read` 951: the key of what is counted holds the currency that a person says.
- Harm: 12 hours at 95.00, finished 3 December, entry of 1,140.00 posted for 31 December. On 4 January the finish day is corrected to 28 November. The same work is now "November's, not here on 31 December", 1,140.00, with a Draft: December **2,280.00**. The same happens when the supplier on the work is corrected, and when the currency said for the hours is changed (1,200.00 twice).
- The other half: the work is called off, archived, or its finish day moves to January after our entry is posted. Then there is no row at all, December keeps 1,140.00 that nobody owes, and nobody is told.
- Cure: know an entry by the rule and the record alone (`done:<id>`; for hours by the rule), never by supplier, currency or month, in the reader and in `expected_take`. An entry that stands keeps its row whatever became of its record. Is less owed than it says (also 0.00), it is "Twice in this month" with the opposite, in words that fit: "The work was called off / moved to another month".
- Test: finish day to an earlier month, to a later month, supplier changed, called off, archived. Each after the Post: one row, no second draft, and the opposite brings December to the right figure.

**3. A bill in another currency is taken off finished work as if it were the same money.**
- Place: `read` 536-540 reads the bill's amount and not its currency; 1043 turns it into minor units of the work's currency; `rule` 598-654 does not look at the currency either.
- Harm: work of CAD 1,140.00 is billed whole with USD 832.00 and no quantity. The row says "1 paper has billed a part of it", CAD 308.00 left, and drafts it: **308.00** too much, and again at every later month-end. The other way round a small amount in a larger currency hides what is owed.
- Cure: read the currency of the paper. Where it is another one and not every paper says a quantity, no amount is worked out: "Look first: a bill of USD 832.00 names it", no Draft, and a person says whether it is billed whole.
- Test: the figures above; with a quantity on both sides the hours that are left count as today.

**4. Two lists that are counted cannot both be drafted, and the second person is told that it was done.**
- Place: `read` 951, the key is `-|counted|CAD` for every such rule; `0414` 200-205 looks for an earlier draft by key, month and month-end without the rule; `action` 825.
- Harm: a company counts clocked hours (1,200.00) and hours of a second list, for example one of its own queries (900.00). The first is drafted. The press on the second makes nothing and answers "Somebody made this draft before. Nothing was made again." with the first one's journal. December is **900.00** short.
- Cure: the list the rule counts (or the rule) belongs in the key.
- Test: two counted rules in one company, two drafts, 2,100.00.

**5. An entry by hand: not asked for at two of the three ways, and lost on the first day of the next month.**
- (a) Place: `read` 1086-1090 and 1175-1185: only what repeats is given the entries by hand. A bookkeeper has written 1,140.00 for the outside work by hand on 31 December. The row of the finished work, or of a paper's period, says "Not here" and drafts 1,140.00 more: December **2,280.00**, without "Look first". The design's table "Twice is refused" promises it.
- (b) Place: `read` 1235 makes "Entry 118 was it" the same as "It does not come for December", for every later month-end. Entries like this normally turn back on 1 January. December 410.00, January -410.00; the bill is still away on 31 January. The row says "Not expected", which nobody said, and nothing is offered: January **-410.00** in place of 0.00. This is the harm of the design's must 1.
- Cure: (a) look for entries by hand on the account of the cost for all three; where the account is not known yet, once it is chosen, before the review. (b) "Was it" settles a month-end only as long as that entry stands at that day; after its way back the thing is owed again.
- Test: both figures.

**6. The closed list of what a merge does with every table and every part of a design has no answer for this piece, so two tests are red.**
- Place: test/unit/merge-points-at.test.ts 310-330 (`expected_words`, `expected_takes`) and 461-467 (`expectedRules`). The file runs in the unit suite; the record names only `link-set-later` as red.
- Harm behind it: merging leaves the old bills on the old supplier. Two suppliers are merged on 10 December; the December bill of 432.00 comes under the one that stayed. The other one still "misses" December and drafts 410.00: December **842.00**.
- Cure: bills, words and entries of a supplier that was merged away count for the one that stayed; or, if that is too much now, the row says "merged into ..." and has no Draft. Then the three lines in that test.
- Test: the figure above.

## The design read, point by point
| Point | In the code | Test |
|---|---|---|
| Must 1, carried | yes, `work` 304-314 and 427-434; broken only by musts 1 and 5b above | unit (0.00, 100.00, 410.00) and `expected-carry` |
| Must 2, later paper | yes, `work` 323-338 | `expected`, unit |
| Must 3, refusal | yes, `post` 89-94, one sentence in every case | `expected-twice`, control |
| Must 4, what repeats | yes, `read` 349-370; one rule over the books (`rule` 680) | `expected-carry` |
| Must 5, hours | yes, `read` 908-948, asked for each month-end | `expected-hours` |
| Check at the Post in the write transaction, not for a way back | yes, ledger-capability-executor.ts 711-733 and 1458 | `expected-twice`; that a company without the part makes one look-up more is not tested |
| Income only shown; accounts of goods left out; opposite entry | yes, `read` 1483-1490, `action` 605-610 and 188-192 | income: no database test |
| "This one is for ...", others said in "why", what to narrow when there is too much, ticked rows | in part or not, see shoulds | - |

## Amounts worked out by hand, right
- Six bills, 2,460.00 / 6 = 410.00. December 410.00; January -410.00 + 432.00 = 22.00; with 395.00: -15.00. Costs owed ends at 0.00.
- 5 of 12 hours billed in December at 475.00: 7 x 95.00 = 665.00. After our entry of 1,140.00: opposite, then 665.00; December 475.00 + 665.00 = 1,140.00.
- 900.00 over three months by days, floor of the running total: the three parts always add up to 900.00.
- Tax: posted cost lines, and line amounts before tax for finished work. Right.
- Closed books, a month that has not ended and the time before the books start are refused in the database as well (0414, 213-217). An entry that named its day cannot be turned back earlier by hand (0402), so that case is closed.

## Shoulds
1. **Another "Reverse on" passes the Post** (`post` 83 asks only that there is one). With 1 February in place of 1 January, January holds 432.00 in place of 22.00. Ask for the first day after the month-end.
2. **"It does not come any more" does not stop its draft.** The row stays "Drafted" (`work` 326), so the Post goes through, although `post` 105 says "somebody said so". Refuse it, or change the sentence.
3. **A job added on the draft is lost in the opposite** (0414, 83 and `action` 189: account, side, amount). The job shows 410.00 + 432.00 = 842.00 in December and "no job" -410.00. Carry the marks of the posted lines.
4. **One thing hides another without a word** (`read` 1344-1354). A supplier with a monthly bill of 410.00 and one finished job of 95.00 on the same account: only 95.00 is offered, not 505.00. The design wants the other one named in the row; say it and let a person keep both.
5. **"This one is for ..." needs a row to stand on.** December is closed, its bill came in two parts in January (200.00 and 232.00). The second part counts as January's own, January's row is gone, and there is nothing to press.
6. **A new average changes months before it** (`read` 902). 30.00 said for December, 28.00 for January: December's posted 1,200.00 becomes "Twice in this month, the paper is here", which is not true. Take the average that was said for that month-end or before.
7. **More is owed than was drafted** (hours clocked late, 12 hours become 15): the row says nothing. Name the difference, 285.00.
8. **A bill for the whole work at a lower price without a quantity** (1,080.00 for 1,140.00) leaves 60.00 at every month-end. Say in the row that "It does not come any more" ends it, and in the record as a limit.
9. **The usual supplier bills in another currency this month:** the row in the first currency should say so.
10. **Speed.** `read` 743-746 reads the books from the oldest entry this part ever made, so each year makes the page slower; it is at 0.96 to 1.10 s already, and past 100,000 groups the list, the presses and the Post of such a draft all stop. Go back only for entries that are not settled. `read` 1344 compares every row with every row before the limit of 2,000 is asked: 10,000 finished jobs are 100 million comparisons. Measure finished work, not only bills. The look-up of a posted draft (0414, 89) leaves out the type, which the index needs in the middle (0079, 254).
11. **Too much to read** reaches the Post as "This is not expected any more: somebody said so" (`post` 101-105). Say what is true, and what a person can narrow.
12. The link from a line's record to its supplier is not among the things asked for (`expected-source.ts` 101: left out where there is a parent). Who is kept from that link would still read the supplier's name.
13. CAD stands in the code as the first currency (`read` 935; `action` 447, 468, 983). Take the company's.
14. The record says that the three buttons stay closed in the real sign-in. What is closed there is the change `declareExpected` (staff-review-kinds.ts 162); the buttons themselves are handed over (composition-root.ts 461) and would work in a design that an installer put there with such a rule. Say it that way.

## Rights, companies, RULE ZERO
- The record's list is complete against the snapshot: two tables, eight functions, four of them for the pages' login, no new login, role or right. Each table is closed, scoped by company, and only added to. No function of others is written again.
- `expected_draft` asks no right; it tells the rule's name, the month and whether it is the newest, to the pages' login alone. The record says so. The three others ask the company and the journal.
- Who may not read every list whole gets no row of that rule and no press. No sum or count tells it. Who can see the hours' list reads the average cost; with one person employed that is their pay. The page says it; the owner should hear it.
- Nothing posts by itself and nothing is drafted without a press. A retry and a form sent again are told what they did, tested with real connections.
- No page, form or type is known by name. A company adds, changes and takes it off in Customize; tested in a running company.

## Tests and controls
15 controls, each on one line of its own and red for the reason it names. Not tested: a void; a record changed after its entry; other currencies; income in the database; two counted lists; an opposite of an entry with marks; the Post of a person's changed "Reverse on"; clicks in a browser (the record says so).

## For the joiner
- 0414 is taken on main (0414, 0415) and the branch of the next batch goes to 0419. The migration only adds, so a new number is enough. Its base brings 0412_books_marks, which needs a number as well; this piece uses only columns that 0387 had.
- Reader 297 lies below main's highest (303): give it a new one above.
- The check at the Post fills `review` of the one document post. No branch I looked at fills it too; a later one has to call both.
- Both sides change: step-catalog.ts, reader-rungs.ts, document-posting-engines.ts, refusal-words.ts, engine-sources.ts, engines-in-use.ts, schemas.ts, normalize.ts, compiler.ts, projections.ts, targets.ts, render.ts, serving-gateways.ts, merge-points-at.test.ts, the unit lists in package.json, the shards in ci.yml and the count of tables (401 here).
