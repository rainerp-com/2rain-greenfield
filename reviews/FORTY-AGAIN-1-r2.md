Verdict: ACCEPT
38b00c606a01a387c5d1b36d3fbf9715898d07e0

Range read: fe3d1c11d..38b00c606a without packet/BATCH-283, with git only. Nothing was run by me; test results are the lane's word.
ACCEPT is for the code and its tests. **Point A is not delivered yet**, see 1: the packet is not CODE FINAL.

## Findings, worst first (none blocks the code)

1. **The New Year runs of 2 and 31 January and 28 February have not been done.** The record says so in three places (Status, "Where this stands", "New Year"), so it is honest, but they were asked for and there is no result to judge. Only 1 January is whole. 2 January is covered for the reports themselves by `test/postgres/report-days.test.ts` (its company day is 2027-01-02). Finish them before CODE FINAL; a product red found there needs a new read.
2. **Gates in the record are behind the code.** "After the cures, today" names `tasks-books` and `tasks-rental` only, and those ran before this change. `report-days` 9 of 9 stands under New Year. No result is given for the other files touched here: `own-result`, `cash-flow` and the unit test `own-result-customize`. Say whether they ran on 5423e3d8ee.
3. **The table leaves out forms that take two times as facts:** an agreed price (`surface-runtime.ts:15959`, first and last day), a pause of a hire (`booking-pauses.ts:213`) and the hours of a booking (`surface-runtime.ts:21696`). They are no reports and nothing should be moved there. The pause form refuses in words; I did not follow the other two to their refusal. Either name them or title the table "A report that takes two days".
4. **A condition "is from ... to ... (days)" in Customize** (`packages/customization/src/condition-draft.ts:172`, `both` at 95): I saw no check there that the first day is not after the last. Typed the wrong way round, the list would stay empty with no word. Older code, not this packet's.
5. **The file of a report over records names no days** (`packages/runtime/src/declared-report.ts`, `reportCsv`). Its rows are of the right days, but whoever gets the file cannot see which. Older than this packet. The files of reports over an engine's rows carry From, Through and the sentence.
6. **Year 1 on an engine report** (`source-report-run.ts:248`): the answer is the general sentence, "Give the first and the last day, the first one not after the last...", below the form, not beside the box and not quite the reason. Nobody meets it in real work.

## What was asked

**B1, cured.** `module-runtime-interpreter.ts:1752` gives `reportPage` the days that were read (`used`). The page's binding, the export link and the next-page link now hold the same days.

**"My result", cured** (`my-result.ts`, `surface-runtime.ts`). The shared rule `forAskedDays` is used by the books and by this page. 31 December asked with From 1 January moves From and says so; a day that is none is refused in its box, with what was typed and no figure. Who has no such page still gets 404 for every day. The database still decides whose result it is. Links behind the amounts take the days of the answer (`component-registry.ts:10473`), not the typed ones.

1. **Same days everywhere: yes.** Page, totals, chart and file come from one reading. The second page carries the moved day. A figure's link keeps the typed days and is moved again by the same rule, so its records are the same, and that list now says so. Printing is the page itself.
2. **Never moved in silence: yes.** Each place that moves a day puts the new day in the box and the sentence on the page. On the second page of a moved report the box shows the moved day; the sentence stood on the first.
3. **Days: right.** Only calendar days are compared, and "today" is the company's day. A book year begins on the first of a month, so 29 February is only ever a last day: Through 2028-02-29 gives From 2028-01-01, and "the year before" ends 2027-02-28. "Before 1 March 2028" counts through 29 February. Limit, stated in the record: reports over rows and records use the month set today; no page sets it yet.
4. **The table: every report I could find is in it.** Searched for date boxes, address names and comparisons of a first with a last day. Tax report, statement of an account and ledger file refuse in words, as it says. Companies together has the rule and no page. Calendar, work plan and map take one day.
5. **Tests bite.** `report-days` presses Next page (60 more groups, total 62 on the second page), the file (60 rows and North 2, nothing of the other year) and the figure (2 records, sentence). With `input` put back, the next page and the file answer 409, so it goes red. `own-result` checks boxes, sentence, 1,800.00, both refusals and the 404. The changed line in `cash-flow` is no weakening: it asked for a refusal that the ruling replaced, and a day that cannot be is still 422 there. The two cases taken out of the unit test's refused list are asserted the new way beside it, and are still refused for the entries behind an amount.
6. **31, 35 and 39: honest.** 31 is the prepared draft, issued and emailed, marked S. 39 is Priya's file and matches and Nora's presses, marked S. 35 is counted as not done, "by hand", and 4.04 is said to be read from the plan, not posted. 39 of 40, with 17 clicked, 2 clicked but for the design and 20 by operations, agrees with the rows.

RULE ZERO: no report is named in the shared rule. "My result" is an older page of its own; it got the rule, not more page. No migration, no right.

## Not read
The step from task text to test for the other 37 tasks (read in the two earlier rounds). The cures of batch 283, which are not in this branch (b3fdd18bc is not an ancestor): after that merge, look at hand resolutions.
