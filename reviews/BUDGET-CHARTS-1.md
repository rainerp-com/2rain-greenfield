Verdict: ACCEPT
bbd2dc1e0b7ef11e88c9c66356dd30b18aaafce0

# Round 2

Read: everything since 43db475308 up to b99f86a840 ("code final, round 2") and the one commit after it, bbd2dc1e0b, which I name above because it matters: at b99f86a840 the control `paste-stored-already-named` matched its line zero times; bbd2dc1e0b changes only that control. Reading only, nothing run.

## The four blocking points: closed
1. **A budget for some of the months.** 6,000.00 against 1,000.00 for January to March now reads "3000.00 for 3 of 6 months | Not compared: no budget for 2026-04; 2026-05; 2026-06", and Expenses and Net result say "Not compared". Rows without account, month or amount are counted and named, a row without a month too (the list is then read to its end). A withheld value is asked before an empty one. The facts for the assistant carry the missing months and the same notes.
2. **No budget is no longer 0.00.** Revenue without a budget reads "No budget"; Net result compares only when both sides have a budget; a sum says "1 posted account has no budget"; only unknown codes: no columns, and the codes are named. The unit test with the wrong words is corrected.
3. **A corrected amount.** 12,000.00 stored and 13,000.00 sent with the same key gives "stands already; 13000 was not saved", at Check, at Add and at Go on. What the page calls added is read back from the store.
4. **The chart in the real sign-in.** `kind=chart` is closed in `STAFF_PARTS_CLOSED` for reports and named measures, alone and inside a set, and in SQL: 0304 is the text of 0302 with exactly those two rows more. The two closed lists are compared by the existing test, and the new names are in the JSON. The three older controls that lived in this function point to 0304 and match once; those left on 0302 are about its other functions. There is no name yet that opens the chart; that is the closed state you ruled.

## Smaller points of round 1
All eleven are done except 10 (one budget and one currency for the whole application), which is not in the record. The budget has its own 2 seconds after the statement is read and allowed; a locked table, 4,000 more rows or any other failure leaves the posted figures whole, with a sentence. Account names are asked on the first day of the books, with a test for the 55th account. The dollar list covers every currency a money field can have today (CAD, USD, EUR).

## Rule J
Nothing refuses on a guess. The budget is what the company named; its list is the type's own generated list; a month without a row is reported and not filled in; a paste is refused only for what it says itself.

## New small points, none blocking
1. **A month with no planned cost blocks the year.** Insurance: 1,200.00 in January, nothing in the other months. The year reads "Not compared", and so do Expenses and Net result. Entering 0 solves it, but no sentence says so, and "-", which a spreadsheet shows for zero, is dropped on pasting without a note (`budget-paste.ts`, `EMPTY`). Add "Enter 0 for a month without a budget" to the line or a note, and name the "-" cells on the check page.
2. **A false count at the limit** (`surface-runtime.ts`, after the saves). 4,900 rows stand from the first pasted month on and 300 are added: the read-back answers "too many", so the page says "0 amounts are in the budget now … 300 amounts are not added yet", though all are stored. Fall back to the number of saves that succeeded.
3. **Bars with a month and a second group** (`report-chart.ts`, `dated.slice`). The 11 latest rows are not the 11 latest months. By month and place, with 20 places, only places 10 to 20 of the last month are drawn; place 01 with 90,000.00 goes into Other. Take the latest only when the period is the only group, else the largest as before.
4. A type whose three fields are optional is read over all years, so 5,000 rows in all, not in the period, end the comparison and the paste page. The sentence gives the way out; requiring the fields does too. Worth a line in the record.
5. The control `chart-goes-with-its-table` goes red because an empty `chart` key appears, not because a chart is drawn. It proves enough, but only just.
6. The record still says BUILDING, gives the old rule "no budget in the period" and does not list what is new in company B's three moved texts.

## Tests and controls
The new tests carry the amounts (6,000.00 / 3,000.00; 50,000.00 without a budget; 12.00 / 10; 14.10 hour; 129.00 with 118.00 as Other). All 35 controls match exactly once at bbd2dc1e0b and name tests that exist. The owner now names the budget by clicking, the line chart is clicked, and the statement's width on a phone is checked.

## For the join
0304 restates `staff_member_closed_part`: whoever joins later must start from it, renumber it, and move the three older controls (BATCH-266 one, BATCH-268 two) and this lane's one with it. Shards 487 and 488, readers 227 and 228, CLASSIFIED 2123.

## Not verified
Any run of tests or controls; real reading times (the test only prints them for 2,000 rows).

---

# Round 1 (REVISE, at 0a47ca8903c0d2af95094c23fb75331ab6974d11)

Read against base 50bda0f31, by reading only; no test was run. The branch has two later commits (tip 43db475308). They change only the expected-red file and `part-pairs.json` and close nothing below.

## Blocking

**1. A budget that covers only part of the period, or a row that lacks a part, is compared as if it were complete.**
`packages/postgres-provider/src/ledger-budget.ts:119` returns the sum of whatever months have a row; the notes (`:164` on) name only accounts with no row at all. `packages/runtime/src/company-budget-rows.ts:118-119` skips a row without account, month or amount and says nothing. The three fields may be optional (`budgetTypeOf` only refuses *other* required fields).
- Example A: account 6000 is budgeted at 1,000.00 for January, February and March. The statement for January to June has 6,000.00 posted. It reads "6000.00 | 3000.00 | 3000.00 over budget". Spending was 1,000.00 every month, and nobody is told that April to June have no budget.
- Example B: a row "April, 5000.00" was saved with the account left empty. Budgeted expenses are 5,000.00 too low, with no sentence.
- Smallest repair: for each account in the comparison, find the months of the period without a row and add a note ("6000 has a budget for 3 of 6 months: none for 2027-04, 2027-05, 2027-06"); its line should not say over or under without that. Return skipped rows of the period as a count with a sentence. In the same `if`, test `withheldFieldIds` before the "empty" test, so a withheld value can never pass as an empty one.
- Test: both examples in `test/unit/company-budget.test.ts`, and a control that removes each note.

**2. Revenue, Expenses or Net result without any budget reads as a budget of 0.00, in words that are false.**
`ledger-budget.ts:140` and `:170` start the totals at '0', and `ledger-statement-read.ts:272` always prints them. The account line correctly says "No budget".
- Example: a company budgets only its costs, rent 3,000.00. Posted: income 50,000.00, rent 3,200.00. The Result table reads Revenue "0.00 | 50000.00, more income than budgeted" and Net result "-3000.00 | 49800.00, better than budgeted". No income was ever budgeted. If every row names an unknown code, all three lines compare with 0.00.
- The note about accounts without a budget does not undo the sentence in the cell. The unit test at `company-budget.test.ts:192-194` fixes the wrong words as expected ("Revenue 0.00, as budgeted", "Net result 800.00, better than budgeted").
- Smallest repair: leave `totals.income` or `totals.expense` undefined when no known code of that class has a row, and `net` undefined unless both have one. `beside` then already prints "No budget". When no code is known at all, answer `notShown` with the list of codes.

**3. A corrected amount is reported as saved while the old one stays stored.**
`apps/web/src/budget-paste.ts:354` treats a stored row as "stored by this press" from its record ID alone. The ID (`:56`) is made from key, account and month, not the amount. The form "Something wrong?" carries the same key (`component-registry.ts:5894`, `:5950`), and `surface-runtime.ts:16895-16898` counts such a row as added.
- Example: 4000, 2027-04, 12,000.00 is added. The person goes Back, corrects the text to 13,000.00, presses Check (no problem is named, the table shows 13000) and Add. The page says "1 amount is in the budget now". Stored: 12,000.00. The same happens after "It stopped at line 2", where Back is the only way to correct that line.
- Smallest repair: `done` only when the stored amount equals the pasted one as an exact decimal; otherwise the ordinary problem "has a budget for 2027-04 already (12000.00)".
- Test: same key, other amount, in `budget-paste.test.ts`; and a control. Today's test uses the same amount only.

**4. The chart is not closed in the real sign-in, and the guard test for that must be red.**
The record says "Both kinds stay closed in the real sign-in" (line 35). `declareBudget` is closed (`staff-review-kinds.ts`, after own review). The chart is no kind of its own: it is a new output inside `addReportRevision`, which the installer may open (`EVERYDAY_KINDS`), so it opens together with reports. `patchFieldNames()` now finds `kind=chart`, `shape`, `shape=bars`, `shape=line` in `addReportRevision`, and in `addMeasureRevision`, which holds the same outputs. None is in `test/helpers/staff-kind-fields.json` or `STAFF_PARTS_CLOSED`, so `staff-review-kinds.test.ts:69` ("has a field nobody ruled on") fails, at the later tip too.
- Smallest repair by the brief's rule: `kind=chart` in `STAFF_PARTS_CLOSED.untilOwnReview` for both kinds, the same line in `staff_member_closed_part` (last text: migration 0302; a new one from 0304), and the remaining names in the JSON. If the orchestrator rules that a chart is only a look, the names in the JSON are enough, and the sentence in the record must change.

## Smaller points

1. **Many rows can cost the whole statement.** `ledger-report-read-model.ts:435` reads the budget inside the statement's own 5 seconds, one list page after another (50 pages of 100 for the permitted 5,000 rows). If time runs out, the answer is "query-budget-exceeded" and the income statement is gone, also for somebody who had it yesterday. Not measured by me and not tested by the lane. Repair: give the budget a share of the time (say 2 seconds) and answer `notShown`; add one test with about 2,000 rows. This is the first thing to fix after the blocking four.
2. **"The accounts could not all be read" becomes permanent.** `ledger-report-read-model.ts:447` asks a trial balance up to the end of the period only to learn names; that function refuses above 10,000 facts, about 250 accounts for 40 months. From then on one budgeted account without a posting removes the whole comparison. Repair: ask as of `meta.booksStart`; the names are the same. The second page of accounts (over 50) has no test.
3. **"$" is taken into a budget in another currency.** `budget-paste.ts:291` checks only a known code, and "$" gives none (`exact-decimal.ts:25`). "$1,200.00" pasted into a EUR budget is saved as 1,200.00 EUR, while "€" into CAD is refused. Refuse a marked amount without a code when the budget's currency does not use "$".
4. **A column with an empty heading is dropped without a word** (`budget-paste.ts:195`). Headings "Account, Jan 2027, (empty), Mar 2027": 500.00 under the empty one is neither taken nor named. Name such a column when it holds anything.
5. **"2027-13-01" or "2027-04-32" ends in an error page.** `budget-paste.ts:92` calls `toISOString()` on an invalid date, which throws; the pasted text is lost. Check the validity first.
6. **Account codes such as 4000-01** are read as a month (`budget-paste.ts:172` also looks at column 1). Three plain columns without a heading are then taken for one column per month and refused with sentences that do not fit. Leave the first column out of `heads`.
7. The chart leaves out the unit that the table shows after a quantity (`component-registry.ts:10606`); "14.10" may be hours or kilograms. Add `unitId`.
8. Bars by month: with 30 months the 11 largest stand in calendar order (`report-chart.ts:103-107`), so January, March and July look like neighbours. The note says "largest"; showing the latest ones, as the line does, would be clearer.
9. `report-chart.ts:129` says a sum "does not add up" also when only the total is missing.
10. One budget with one fixed currency for the whole application: with a CAD and a USD company, only one can compare. Say so in the record.
11. The comment "NUMBER-OWN-1: how many…" (`component-registry.ts:5850`) now stands above the budget page.

## Looked at and found right
- Rights: list right, own records only and the three hidden fields are asked before anything is read; a refusal leaves no trace and no sentence. The chart is made after the page's own checks from the same groups; without the field, chart and table are both gone (clicked).
- Signs for income, cost and result; a credit balance on a cost; exact cents; double rows; half months; one record; a second currency.
- 1.234,56 and 1,234.56, brackets and minus signs, a month in two readings; an unknown or another company's code is named with its amount.
- Bars and the line start at zero, negative bars go left of it, missing periods break the line, Other is the exact rest, currencies stay apart. Every bar has name and figure as text; names are escaped in HTML and SVG.
- A company without the parts: no key in its release, no reader floor, no link on its lists. The shared style sheet grows by the chart rules, as with earlier packets. No migration, permission or role; no industry word; nothing posts.

## Controls
The 22 change what they name and expect a fitting reason. Missing: the findings above, the paste page's rights, "a chart goes when its table goes" (tested, no control), and a clicked line chart. The statement's width on a phone is not checked in the clicked journey.

## Join notes
Readers 227 and 228, shard 487, `company-rule-pins.json` and `staff-kind-fields.json` will clash with other lanes. Three texts for company B moved (targets, schema, words); the record does not list yet what is new in them.

## Not verified
Any test or control run, real reading times, the drawing in a browser, `part-pairs.json` of the later commits.
