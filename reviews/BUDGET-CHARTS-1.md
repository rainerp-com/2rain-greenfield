Verdict: REVISE
0a47ca8903c0d2af95094c23fb75331ab6974d11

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
