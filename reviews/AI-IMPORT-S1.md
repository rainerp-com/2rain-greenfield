Verdict: REVISE
7cd37563ddd36e3b1a0ae84f65bdb45f83d129ce

Read: the packet's own commits cacd284d7..7cd37563d (the last one only adds a line to the record; the code is that of 1d939d761). By reading only. The one thing executed is a timing of a single regular expression copied by hand (defect 2). `plan.ts` is `packages/runtime/src/import-profile/plan.ts`; `provider` is `packages/postgres-provider/src/record-file-import.ts`.

## Blocking

1. **An amount the file says is in another currency is stored as the field's own currency, with no word** (`plan.ts:333-339` and `:379-391`). Record claim 4 says another currency refuses the row. Two ordinary files get past it, and in both the totals "agree".
   - a. **The currency column is matched to a field.** Line 383 skips the comparison as soon as `choices[other]` is set, even when the money field is fixed to one currency. The page itself leads there: a `Currency` column with no field is proposed as a new text field.
     Scenario: Depot, Monthly fee fixed CAD, file `Code,Site name,Monthly fee,Currency` with `D-1,A,100.00,USD` and `D-2,B,200.00,CAD`. With Currency left out, row 2 is refused, correctly. Press "Preview new field Currency", approve it, import the same file: Currency now finds its field, no row is refused, the page says `300.00 CAD | 300.00 CAD`, and D-1 is stored as 100.00 CAD.
   - b. **One unreadable cell switches the check off for every row.** A column counts as a currency column only when every filled cell is an ISO code (line 336). Same file, Currency left out, plus `D-3,C,50.00,n/a`: the check no longer applies, D-1's 100 USD is offered as CAD, and the total reads `350.00 CAD | 350.00 CAD`. The profiler already reports this (`currencyUnreadable`, `currencyConflict` in `badRows`), but `readRows` uses only `possibleTotalRow` (line 328).
   - Fix: for a money field with a fixed currency, compare every row with the file's currency column whether or not that column is matched. Skip only when the money field takes its currency from the record AND the column is matched to that currency field. Recognise the column by its heading as well as by its values, and refuse the rows whose code cannot be read.
   - Test: the two files above in `test/unit/file-import-plan.test.ts` (row 2 refused in both; row 4 refused in b), and an expected-red control that puts the `choices[other]` skip back. Today only the left-out, all-valid column is tested, and no control covers currency.

2. **A small hostile file stops the staff server for everybody** (`packages/runtime/src/import-profile/exact-decimal.ts:110`, first reachable by a signed-in upload through this packet). `/\s*([A-Z]{3})$/u` takes quadratic time on a long run of spaces inside a cell. A cell may be 16 KB; `1`, 16,000 spaces, `x` took about 180 ms per call on this laptop (Node 22.22.2).
   - Scenario: one column, 15 such rows, 240 KB, inside every limit. By reading, each cell is parsed about six times while the file is profiled (two in `numberStyleOf`, one in `allNumberColumns`, two in `addTo`, one for the column): about 90 calls, roughly 16 seconds. It is synchronous, so the process answers nobody meanwhile. It runs again on Read, Check and Confirm, and runs before `boundedImportAttempt`, so the 5-second limit never applies.
   - Fix: refuse a cell longer than any number can be (say 64 characters) before parsing it as one, or take the trailing code off without the unanchored `\s*`. Also give this page a smaller cell limit than 16 KB.
   - Test: `profileCsv` on that file within a small time budget.

## The questions asked

- **Can a file's text steer the assistant past the person?** No, not today. No assistant is wired anywhere. The code would send headings and types, never cells, and an answer can only pick listed fields or a fitting new field, which the person still previews, drafts and sends. See note 2 before one is wired.
- **Lost, doubled or changed rows?** Lost: no; left-out and earlier rows are listed on the check page. Doubled: the same rows sent again are safe (re-sorted, moved columns, other matching, two presses, archived), but a line repeated inside one file becomes two records and nothing says so (note 1), and a file that gained or renamed a column is all new rows (note 6). Changed: yes, the currency, through defect 1.
- **Fields or a company the person may not write?** No hole found. The `IMPORT` channel only refuses more than the ordinary form does; it skips no check. Fields come from the release's writable create inputs that the ordinary form shows; create, list and get are asked for this company; the write scope is that company only; the token binds company, person, release and policy.
- **File content in logs?** The packet logs nothing, and refusals quoting a cell go only to the person's page.
- **Size limits?** 256 KB, 100 rows and 64 columns are enforced while reading; multipart is read only after sign-in. The time limit does not cover profiling (defect 2).
- **A live model?** None, in code or tests.
- **Fields outside review?** No. Preview, Save and Send are separate presses, each asks for the author's live right, and Save and Send call the same two services as the Builder, behind the same grant check.

## Not blocking

1. Two identical rows in one file are added as two records with no sentence about it. The design note says every group of exact duplicates asks the person [A13]; the record says A13 was ported and does not explain this. The profiler already finds them (`duplicates.exactRows`). Naming those rows on the check page would be enough.
2. `component-registry.ts:7047` says "Same name" for every matched column, and `ColumnProposal` does not say who proposed it. With an assistant wired, a match it chose (perhaps because of a heading's own words) would be shown as "Same name". Mark the origin before any provider is wired.
3. The import page, its Confirm and its result never name the company, and the sidebar's company is missing too (`renderFileImport` passes no workspace context). Someone with two companies in two tabs approves "Add 3 records" without being told where. Please add it.
4. An ordinary file with a number column 1, 2, 3 is refused: row 4 "looks like a total" because 3 = 1 + 2. The advice "change its label if it is a record" is false here, since that rule reads no label, and leaving the column out does not help either.
5. A second press of Confirm (an ordinary double click) can answer "so nothing was added" or "could not be checked... Nothing was added" although the first press added the rows. The test accepts either answer. Say "already added" when every row now has its record.
6. A heading added or renamed between two sends makes every row new, with no hint. The record lists edited rows, not this.
7. If the read-back after the commit fails, `app-server.ts:516-526` turns any error into a 403 "permission denied" page although the rows are in. The same catch hides every internal fault on this page.
8. A 5-second expiry during COMMIT says "Nothing was added", which may be untrue. Sending the file again is safe.
9. `addedBefore` counts any answer except `not-found` as "added before", including `unsupported`. Accept only `exact`; anything else should stop the check.
10. A real record whose first cell starts or ends with "Total" and whose numbers equal the sum above is left out as "total row". The check page says so; the "Added N" page does not.
11. When a row fails with a gateway refusal the run stops there, so "Rows ready" and "Rows refused" leave the later rows uncounted.
12. A row whose only filled cells are in left-out columns becomes an empty record if nothing is required.
13. The import engine refuses a negative number unless the release declares the field signed. This packet sets `signed: true` on every number field (provider:187), so `(100)` and `100-` are stored as -100. The ordinary create decides and the total shows it, but the record should say so.
14. A draft refused with `CUSTOMIZE_LABEL_KEY_TWO_STEPS` shows the Builder's sentence there and a "permission denied" page here (`staff-import-field.ts`).
15. Each proposed field's form carries the whole file again: 64 proposals of a 256 KB file make a page of about 22 MB.

**For the owner:** "$" names no currency, so the lane lets "$100" into a CAD or a USD field, and into a plain number field where "EUR 100" is refused. Currency rules are reserved for the owner and the record does not list this choice. No tax or variance ruling was taken.

**Generic?** Yes: it works on any record type with one plain create, and the added runtime code has no industry word. The field change is an ordinary `addField`, which the drafter can already write.

## Controls

- All seven `original` texts occur exactly once (counted), and each control removes or breaks what it names. None covers currency (defect 1).
- `file-import-unchecked-file` reverses the comparison instead of removing it. It is still red for the stated reason.
- `file-import-field-outside-review` proves only that the token binds the previewed field. That a draft changes nothing live is asserted in the test, not by a control.
- `file-import-total-disagrees` covers one of the two paths to that refusal; `totalMismatch` has no control.
- The file's sum and the stored value come from the same number reader, so the totals catch a wrong write, never a wrong reading. That is why defect 1 "agrees". The page does not say when a total was not checked against one of the file's own.

## Join notes

- `BATCH-251L` has moved on to b242149d0, so the record's "unchanged since" is out of date; the brief asks for one merge before the final gates. The record claim names head b7efcba42, two documents-only commits behind the tip.
- `app-server.ts`, `component-registry.ts`, `surface-runtime.ts`, `pilot-composition-root.ts`, `package.json`, `repository-hygiene.test.ts` and `reachability-producers.ts` are also changed by BATCH-252, FILL-FROM-FILE-2, STAFF-PUBLISH-SET-1 and AI-NEW-RECORD-1. Regenerate the test lists; do not merge them by hand.
- Both PostgreSQL files name their suite provisionally (about 120 s and 180 s in the lane).

## Not verified

- No test, control, type check or browser run was repeated; the lane's counts are its own.
- The 16-second figure is one timed expression multiplied by a count made by reading; the whole profiler was not run.
- Defect 1 was traced through the code, not executed.
- Row-level read limits (a creator who cannot see a colleague's record) were not followed to the end; the primary key should refuse there.
