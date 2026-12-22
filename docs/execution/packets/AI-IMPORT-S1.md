# AI-IMPORT-S1 — a person imports one CSV into one record type; columns with no field become reviewed fields first

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/AI-IMPORT-S1` from `origin/packet/BATCH-251L`, merged again at `12b491d25`. No migration, permission, grant, change kind, AI exception, dependency or model call. Critical paths touched: none of the AGENTS §4 list; a read is still wanted (it writes records and sends designs for review).

**Start.** Exists on the base: the import engine of ONBOARDING-IMPORT-1 (`record-import-csv.ts`, `-mapping.ts`, `-rehearsal.ts`, `-jobs.ts`: parse, dry run, atomic commit) and the column profiler of AIM-1b (`packages/runtime/src/import-profile`). Missing: nobody signed in can reach it. Its Task needs a `recordImport` surface that no Customize change writes and a permission `permission.import_*` that is not in the release's permissions, so no role and not even the owner seat can hold it (`0107`, `0216`); it matches exact names only, proposes no field, and calls the same file new when the matching changes. The profiler was wired to nothing. The quarry (`packet/AI-IMPORT-DESIGN`) is a note, no code; ported by meaning: N1 (the person's own rights), A8 (secret columns), A11 (row identity never from the mapping), A13 (no silent merge), exact totals, never-guessed dates, separators and currencies. Dropped: its project tables, batches and import permission.
Slice: a page beside **New** on a record type's list, in the person's own create right, using the engine's parser, evaluator and writer transaction, and the Builder's own `addField` draft and review. Follow-ups: last section.

## Claims (each testable below)

1. **Matching.** Each column goes to the one field of the same name (the field's released label, else the words its form shows), and the page says which of these, the assistant or the person matched it, else it is proposed as an ordinary optional field: text, whole number, date or yes/no, from its values. Amounts, empty and secret-shaped columns get a reason, not a proposal (`plan.ts` `proposeColumns`). An assistant may be plugged in: it sees names and types, never a cell or a secret column, and can only pick listed fields or fitting new ones (`withAssistant`); no composition wires one.
2. **Fields only through review.** Reading, matching and previewing draft nothing. Preview, Save draft and Send for review are three presses, each asking for the live Customize author right (`staff-import-field.ts`); the change is byte for byte the Builder's `{addField, screens: record}` through `draftStaffPreview` and `requestStaffReview`. The admission, the two-person rule and the sole-owner exception are untouched. Until it is live the column has no field.
3. **The check saves nothing** and says: rows ready, refused rows with column and reason, rows added before, rows left out (blank, total, a repeat), columns left out, and per number column and currency the file's exact sum beside the sum read back from the records.
4. **Whole or nothing.** Any refused row, or a total that differs, withholds Confirm. A total row that does not equal its rows, a row that looks like a total, an unproved decimal separator or day/month order each refuse the row. Nothing is rounded or converted. **Currency:** an amount going to a money field is compared, row by row, with every column that says a currency (by heading or values, matched to a field or not), its own code and its heading; a code that differs, is empty or cannot be read refuses that row. "$" alone names no currency: the page says the field's, and Confirm needs the person's word on it once for the file.
5. **Confirm adds what was checked.** It repeats the check in the writing transaction and compares an HMAC over every count, refusal, total, record ID, the matching, company, person, release and policy version; otherwise all of it rolls back and the fresh check is shown. "Added N" counts records read back after the commit; if that count fails the page says they are saved and uncounted. The second press of a double click answers "Already added: N".
6. **Once.** A record's ID is derived from company, record type and the row's content by column name (plus a count for identical rows): the same file again, re-sorted, columns moved, matched otherwise, sent by someone else, or after the record was archived adds nothing. Two presses at once are serialised by a lock; the primary key is the last guard. Rows the same in every cell inside one file are named and asked about: each its own record, or one of each.
7. **One company.** The page's company is checked for create, list and get, and the engine's scope and write are issued for that company only. A confirmation for one company is refused in another. Every step, Confirm and the result name the company.
8. **Bounded reading.** Parsing, profiling and planning run in a worker (`record-file-read.ts`) ended after 5 s; it holds the file and the fields' names, no database or environment. No pattern in the readers is slower than linear in a cell; a cell is at most 8 KB, a number 64 characters.

## Files

New: `packages/runtime/src/import-profile/plan.ts`, `packages/runtime/src/record-file-import.ts`, `packages/postgres-provider/src/record-file-import.ts`, `packages/postgres-provider/src/staff-import-field.ts`, `record-file-read.ts` and `record-file-read-worker.ts` beside them. Small edits: `profile.ts` (`isoDateOf`, `isTotalLabel`), `exact-decimal.ts` and `record-import-mapping.ts` (linear reading), `record-import-rehearsal.ts` (an observer of read-back values; read archived), `record-import-jobs.ts` (two exports), `component-registry.ts`, `surface-runtime.ts`, `app-server.ts` (page, link, route; larger form only on this route), `pilot-composition-root.ts` (wiring, signed-in host only).

## Review round 1 (REVISE at `7cd37563d`)

- **B1, another currency stored as the field's own.** Both files reproduced red first; the check no longer depends on where the column goes or on every cell being a code. No case was found where the reviewer was wrong.
- **B2, a small file holds the server.** Reproduced: 15 cells of 16,000 spaces took 10.8 s; now under 0.1 s, off the main thread. The same kind of pattern (`/0+$/`) was in the engine's `numericCell`; fixed and controlled.
- Notes fixed: 1 (repeats), 2 (how matched), 3 (company, also in the sidebar), 4 (1, 2, 3 is a line number, and the advice is true), 5 (double click), 7, 9, 10. Note 8: after any failed Confirm the records are looked up before "nothing was added" is said. Test change: two alike rows are now added only after the answer; `"by"` joined the proposals.
- Notes listed: 6, 11, 12, 13, 14, 15 (last section).

## Controls (`test/evidence/AI-IMPORT-S1.expected-red.json`)

All 15 were run red for their stated reason and restored in this round (six on the unit test, nine on `staff-file-import`). `rows-twice` and `bare-dollar` failed as controls at first (the new question came first; an unescaped `$`) and were corrected and run again.

- First round: `file-import-rows-twice` · `file-import-refused-counted` · `file-import-amount-changed` · `file-import-total-disagrees` · `file-import-unchecked-file` · `file-import-field-outside-review` · `file-import-other-company`
- This round: `file-import-currency-matched` · `file-import-currency-unreadable` · `file-import-slow-cell` · `file-import-slow-zeros` · `file-import-read-unbounded` · `file-import-bare-dollar` · `file-import-repeat-unasked` · `file-import-double-click`

## Gates (sandbox PostgreSQL 16, Node 22.22.2)

- Typecheck 0 errors; eslint and prettier clean on touched files; `regen-shared --check` current; `expected-red validate` OK (4894 entries). The built worker (`tsc` output, plain Node) answered a file in 76 ms.
- PostgreSQL files, all run on the final product code: `staff-file-import` 1/1 (105 MB when it ended), `owner-clicks-file-import` 1/1 (deployed processes, Chromium), `record-import` 2/2, `staff-field-preview` 5/5.
- Unit, contract and seam: `file-import-plan` 13/13; the profiler, CSV, corpus, import task, contract and seam files 159/159, run again on the final code. All 37 architecture files: 6 tests fail, and the same 6 fail on the reviewed tip `7cd37563d` in this sandbox (three need a real `docker ps`, three are matrix lock and lease tests).
- Not run: full CI, hosted runners, the other PostgreSQL files, the Playwright specs. Per-record currencies are proved on the unit test only. Both new files name suite `postgres-composed-advancement` provisionally; integration assigns the shard (about 145 s and 160 s here).

## Test it yourself

1. Signed in, open **Locations**, press **Import from a file**, and choose a CSV with the headings `Code,Name,Type,Gate code` and two rows (Type: Store or Warehouse).
2. The first three columns find their fields; Gate code offers **Preview new field Gate code**. Press it, Save draft, Send for review, approve it on Decisions.
3. When it is live, import the same file: all four columns match. **Check the file** shows 2 rows ready and nothing saved. **Add 2 records to** the company named at the top.
4. Import the same file again: "Nothing to add", 2 added before. Change one Type to `Tent`: the row is refused by name and nothing can be added.
Automated: `test/postgres/owner-clicks-file-import.test.ts` clicks steps 1 to 4 (not the Tent row); `staff-file-import.test.ts` tries to break them.

## Decisions

- No import permission (the brief forbids adding one): importing is the person's own ordinary creates, so it needs exactly the create right of that record type and company. The engine's unreachable Task and `0107` stay as they are.
- One field per design: a review admits a single `addField` or a linked-document set today. Several at once waits for STAFF-PUBLISH-SET-1.
- 100 rows, 64 columns, 256 KB a file: the writer transaction's existing 5 s cap took 150 rows here and refused 200. Splitting a file is safe by claim 6.
- The file is carried in the page from step to step and stored nowhere, so it is not virus-scanned either; it is only ever parsed as CSV text.

## Not done, listed

- Excel files (the base has no workbook parser; FILL-FROM-FILE-2's quarry has one), several files, links to other records (a record type whose create needs a link offers no import), date-time and address fields, updating existing records, undo of a file, proposing amount or choice fields.
- A row edited after it was added counts as a new row; only a field marked unique refuses it. Identical rows split over two files count as one, and the check says so.
- **For the owner:** a plain number field (the built-in prices) has no currency to compare with, so a currency column beside it is only listed as left out; "$" there is asked about too. Two currency columns (one per amount) are each compared with every amount, so such a file may be refused, never misread.
- From the review: a heading added or renamed between two sends makes every row new, with no hint (6); after a gateway refusal later rows are not counted (11); a row filled only in left-out columns can become an empty record (12); this packet lets a number be negative, `(100)` and `100-` included, and the ordinary create decides (13); a draft refused as two steps shows a permission page (14); each proposed field's form carries the file again (15).
- No assistant provider is wired: today's proposals are by name and value type, not by a model.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "AI-IMPORT-S1", "base": "12b491d256004e9f4fd028b28aaa3503a75188e3", "head": "8089689590580ebfdbe3e61d9c1bfca00eb020b3", "changedPaths": ["apps/api/src/pilot-composition-root.ts", "apps/web/src/app-server.ts", "apps/web/src/component-registry.ts", "apps/web/src/surface-runtime.ts", "package.json", "packages/postgres-provider/src/record-file-import.ts", "packages/postgres-provider/src/record-file-read-worker.ts", "packages/postgres-provider/src/record-file-read.ts", "packages/postgres-provider/src/record-import-jobs.ts", "packages/postgres-provider/src/record-import-mapping.ts", "packages/postgres-provider/src/record-import-rehearsal.ts", "packages/postgres-provider/src/staff-import-field.ts", "packages/runtime/src/import-profile/exact-decimal.ts", "packages/runtime/src/import-profile/plan.ts", "packages/runtime/src/import-profile/profile.ts", "packages/runtime/src/record-file-import.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/AI-IMPORT-S1.expected-red.json", "test/helpers/reachability-producers.ts", "test/postgres/owner-clicks-file-import.test.ts", "test/postgres/staff-file-import.test.ts", "test/unit/file-import-plan.test.ts"], "symbols": [{"path": "packages/runtime/src/import-profile/plan.ts", "name": "proposeColumns"}, {"path": "packages/runtime/src/import-profile/plan.ts", "name": "readRows"}, {"path": "packages/postgres-provider/src/record-file-import.ts", "name": "recordFileImport"}, {"path": "packages/postgres-provider/src/staff-import-field.ts", "name": "staffImportField"}, {"path": "apps/web/src/surface-runtime.ts", "name": "renderFileImport"}, {"path": "packages/postgres-provider/src/record-file-read.ts", "name": "boundedFileRead"}]}
```
