Verdict: REVISE
0d55e1c0b61da55df38978437e4e7573ebaee66d

Block half: shapes, sources, compiler, customization, words, web and their tests. Read with git only; no test, type check or container was run. Figures, rights in SQL and the database are the other reader's.

The block itself is general and well made. Two points about rights stop it; both are small.

## Blocking

**B1 (permissions). A field kept from a role and a report on own records shut each other out.**
`packages/canonical-model/src/role-reads.ts:77` lists, for a report, only `report.body.(dimensions|operands|filters)[].fieldId`. The new body keeps its columns elsewhere, and for a company's own records a column ID IS the field ID (`packages/canonical-model/src/record-sources.ts:62`, `recordColumnPath` :40). So the field stands at `surfaces[].report.body.engine.rows.columns[].columnId`, `.figures[].columnId`, `.day`, `.rows.restBy/sums/ask` and in conditions. `hidingProblem` (role-reads.ts:959) refuses every mention that is not in that list (:989). It is asked at every change, whichever part came last (`packages/customization/src/apply.ts:458`).
- Example: a haulier has its own type "Fuel fill" with "Cost", and the report "Fills by place" with Cost as a figure. The owner wants to hide Cost from the role "Yard". Refused: "“Cost” cannot be hidden from “Yard”: the page “Fills by place” would still show it, or tell something of it." That is not true: the run asks each column (`source-report-run.ts:90-92`) and the page says "Not shown to you". The other way round, a company that has already hidden Cost cannot make the report at all. The older forms (v1 to v4) allow it for a field they group or filter by; a field they add up (`measures[].operator.fieldId`) is refused there too, a gap from before this lane.
- It fails closed; nothing leaks, so this is the milder of the two. But the promised right for each column cannot be used for a hidden own field, and a company would have to choose between its report and its right.
- Not seen by a test: `source-report-clicks.test.ts` says in its heading that "whoever may not see the cost reads that, never 0.00", but it only takes away the right to the trucks. No source-report test hides a field from a role.
- Cure: add the paths of `report.body.engine` that name a column to `WITHHELD` (and the older `measures[].operator.fieldId` with them), as SMART-LIST-1 did for the conditions of a view (:64), with one ordinary test: hide a field from a role with such a report standing, and make the report with the field hidden. Shown as a figure it reads "Not shown to you"; used in a condition, as the day or as the currency of an amount, the figures that rest on it are not told.

**B2 (permissions). A report leaves out a part the person may not read, and does not say so.**
The contract: a part that may not be read is left out whole "and only that something is left out is said" (`packages/canonical-model/src/engine-sources.ts:166-169`). `seen()` drops such a part without a word (`packages/postgres-provider/src/source-report-run.ts:85`), and the answer (:340-353) carries nothing of it. The list block does it right (`engine-source-list.ts:581`, `partly`). "Due by a day" has one part for each rule (`step-deadline-source.ts:188`).
- Example: rules for "Repair, waiting for parts" and "Rental, out". Seven repairs and two rentals are late. A person who may not read repairs opens "Late by kind" and reads "Total 2" as if that were all.
- Cure: when `partIds.length < source.parts.length` (also for the source of start and end), put one general sentence into `said`, the one the list uses ("Something else can count here too, but it is not shown: you may not see all it is worked out from."), and carry it into the file. One ordinary test with the invented engine and two parts.

## Filed

1. RULE ZERO: held.
   - A company makes, names, changes, copies, takes off and prints such a report on its form; proved by clicking on a type the code does not know (`source-report-clicks.test.ts`, "Fuel fill"), and by a made-up engine through the whole path (`source-report-stock.test.ts`).
   - The three ready reports are data that fills in the form (`ready-source-reports.ts`); `start` only names which. I found no right, layout or behaviour of theirs that a company's own report cannot have.
   - Menu: a report stands beside a list or on a role's first page (`first-page.ts:164`). No report of anybody can be put in the side menu. No privilege of ours, so not blocking; it belongs to MENU-VISIBILITY-1.
2. Left hand-made: the settings behind `?pickList=` (kinds, stages, day, places) and `?lotExpiry=` (`daily-stock.ts:10-11`, `surface-composition.ts:10263`). Owner's settings of an engine, no report page. The record names them; keep them on the list of debt.
3. Order of lines: the form has no position, and empty lines come only at the end (`customize-source-report.ts`, `lineCount`). "A row stands in the first line it fits", so to put a line in the middle all later ones are typed again. Give each line a number for its place.
4. A line name with a comma cannot be summed after it is opened again: the names are joined with ", " (`customize-source-report.ts:148-152`) and read back by `listOf` (:292). "Rent, heat" becomes two names and saving is refused. Use `listText`.
5. A column that is gone while its source stands: the editor opens that box on "None", so saving drops it without a word on the form. The approver does read the new sentences. Name what is gone.
6. Reader's page: conditions, turned lines and what a sum adds up are told to the approver only (`source-report-words.ts`). A company's line "Profit" may be a turned sum of anything. Show `sourceReportWords` folded under the report. The approver's words are otherwise complete: rows, lines in order, what fits none, other sign, start and end.
7. The approver is not told that the reader may change "Within days".
8. The file says nothing of a choice of answers (`only0`), of the `said` sentences, or of a start and end that do not agree; the page says all three (`apps/web/src/source-report.ts:357`, :231-234).
9. Cost at a change: `report-revision.ts:426` gives no index to `reportBindingProblem`, so each v5 report builds its own (`source-report-body.ts:63`) and walks the catalogue once. 40 reports in a replay are 40 walks. Each is a few passes over the lists, not the 90 seconds of before, so I do not block; but `source-report-walks.test.ts` counts only the path that shares an index, and the record's "read once per design" is not true here. Ask `ofCompany` first (an engine's source needs no look-up at replay), or hand one index in. `targets.ts:1968` and :2391 also walk twice.
10. The assistant's prompt: `sourceReportLines` (`ai-draft.ts:2016`) writes every column and answer of every list, linked fields too, into each draft of any report. With 150 types I estimate several hundred kB; not measured. Send all names, and columns only of the engines' sources and of the list in question.
11. In the same place `existing[].sourceId` is always empty: the body keeps it at `engine.sourceId`.
12. A person kept to their own records reads "Due by a day" of those only, and neither list nor report says so.
13. Tests of the deleted pages were carried over to the reports; nearly all cases stand. Weaker: `monthly-books-clicks.test.ts:117` now takes either of two answers. The case of an end that does not agree lives on in `source-report.test.ts:423`.
14. "Due by a day" ends its `row` with a full stop, so the approver reads "one row is One record in a stage that must be done by a day.." (`step-deadline-source.ts:185`).

Point 32: held. The body holds choices only; a renamed, new or missing column and a missing source keep the same bytes, publish, replay and can be taken off (`source-report-replay.test.ts`); an engine's lost source makes that report idle, in words (`source-report-body.ts`, `sourceReportBindingProblem`). What the company itself retires is refused in words, but the sentence does not name the report.
Web: held. All words are escaped, addresses go through `URLSearchParams`, forged columns, days and answers are refused, cells that begin like a formula are quoted, forms need no script, 390 px is clicked, print shows the report alone.

## For the join

1. `engine-rests.ts`: keep this lane's branch for lists that all companies share or that an engine works out (:53).
2. A source that rests on acts (BUTTON-ACTS-1, TICK-ACT-1) is always refused in a report: the asker made at `semantic-query-gateway.ts:2981` gets no `mayDo` (`engine-rests.ts:99`). Pass it there.
3. SMART-LIST-1 has the sentence for a list that is not whole and the role paths for conditions: B1 and B2 should use the same two places, not new ones. No piece of either lane has to be undone as far as I read.
4. INTERCO-REPORT-1: `companies: 'several'` is in the contract, the run takes one company. That is a widening of this run, not a second page.
5. BLOCKS-ONLY-1 is not in this base, so its test did not run here. Read against its baseline: take off "Cash flow statement", "What the pick list is made of", `PICK_CHOICE` and 'undated', and lower the count of `h(title)`; the settings page's title moved to `h(page.title)`. `apps/web/src/source-report.ts` reads `searchParams.get(name)` and needs one entry as a general component, which that test's own rule provides for; no exception for a page is needed.
6. `staff-kind-fields.json`, the migration numbers and reader 265 are worked out again.
