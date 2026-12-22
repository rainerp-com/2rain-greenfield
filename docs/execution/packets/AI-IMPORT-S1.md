# AI-IMPORT-S1 — a person imports one CSV into one record type; columns with no field become reviewed fields first

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/AI-IMPORT-S1` from `origin/packet/BATCH-251L` (`cacd284d7`, unchanged since). No migration, permission, grant, change kind, AI exception, dependency or model call. Critical paths touched: none of the AGENTS §4 list; a read is still wanted (it writes records and sends designs for review).

**Start.** Exists on the base: the import engine of ONBOARDING-IMPORT-1 (`record-import-csv.ts`, `-mapping.ts`, `-rehearsal.ts`, `-jobs.ts`: parse, dry run, atomic commit) and the column profiler of AIM-1b (`packages/runtime/src/import-profile`). Missing: nobody signed in can reach it. Its Task needs a `recordImport` surface that no Customize change writes and a permission `permission.import_*` that is not in the release's permissions, so no role and not even the owner seat can hold it (`0107`, `0216`); it matches exact names only, proposes no field, and calls the same file new when the matching changes. The profiler was wired to nothing. The quarry (`packet/AI-IMPORT-DESIGN`) is a note, no code; ported by meaning: N1 (the person's own rights), A8 (secret columns), A11 (row identity never from the mapping), A13 (no silent merge), exact totals, never-guessed dates, separators and currencies. Dropped: its project tables, batches and import permission.
Slice: a page beside **New** on a record type's list, in the person's own create right, using the engine's parser, evaluator and writer transaction, and the Builder's own `addField` draft and review. Follow-ups: last section.

## Claims (each testable below)

1. **Matching.** Each column goes to the one field of the same name (the field's released label, else the words its form shows), else it is proposed as an ordinary optional field: text, whole number, date or yes/no, from its values. Amounts, empty and secret-shaped columns get a reason, not a proposal (`plan.ts` `proposeColumns`). An assistant may be plugged in: it sees names and types, never a cell or a secret column, and can only pick listed fields or fitting new ones (`withAssistant`); no composition wires one.
2. **Fields only through review.** Reading, matching and previewing draft nothing. Preview, Save draft and Send for review are three presses, each asking for the live Customize author right (`staff-import-field.ts`); the change is byte for byte the Builder's `{addField, screens: record}` through `draftStaffPreview` and `requestStaffReview`. The admission, the two-person rule and the sole-owner exception are untouched. Until it is live the column has no field.
3. **The check saves nothing** and says: rows ready, refused rows with column and reason, rows added before, rows left out (blank, total), columns left out, and per number column the file's exact sum beside the sum read back from the records.
4. **Whole or nothing.** Any refused row, or a total that differs, withholds Confirm. A total row that does not equal its rows, a row that looks like a total, another currency, an unproved decimal separator or day/month order each refuse the row. Nothing is rounded or converted.
5. **Confirm adds what was checked.** It repeats the check in the writing transaction and compares an HMAC over every count, refusal, total, record ID, the matching, company, person, release and policy version; otherwise all of it rolls back and the fresh check is shown. "Added N" counts records read back after the commit.
6. **Once.** A record's ID is derived from company, record type and the row's content by column name (plus a count for identical rows): the same file again, re-sorted, columns moved, matched otherwise, sent by someone else, or after the record was archived adds nothing. Two presses at once are serialised by a lock; the primary key is the last guard.
7. **One company.** The page's company is checked for create, list and get, and the engine's scope and write are issued for that company only. A confirmation for one company is refused in another.

## Files

New: `packages/runtime/src/import-profile/plan.ts`, `packages/runtime/src/record-file-import.ts`, `packages/postgres-provider/src/record-file-import.ts`, `packages/postgres-provider/src/staff-import-field.ts`. Small edits: `profile.ts` (`isoDateOf`), `record-import-rehearsal.ts` (an observer of read-back values; read archived), `record-import-jobs.ts` (two exports), `component-registry.ts`, `surface-runtime.ts`, `app-server.ts` (page, link, route; larger form only on this route), `pilot-composition-root.ts` (wiring, signed-in host only).

## Controls (`test/evidence/AI-IMPORT-S1.expected-red.json`)

All 7 were run in the lane, each red for its stated reason and green when restored (six on PostgreSQL runs of `staff-file-import`, `total-disagrees` on the unit test). `rows-twice` and `total-disagrees` failed as controls at first and led to better tests. Five ran on `6cc60ef50`; the later commit only reordered blocks of that test and widened the unit test, and those two ran on it.

- `file-import-rows-twice` · `file-import-refused-counted` · `file-import-amount-changed` · `file-import-total-disagrees` · `file-import-unchecked-file` · `file-import-field-outside-review` · `file-import-other-company`

## Gates (sandbox PostgreSQL 16, Node 22.22.2)

- Typecheck 0 errors; eslint and prettier clean on touched files; `regen-shared --check` current; `expected-red validate` OK (4882 entries); boundaries pass.
- PostgreSQL files, all run on the final code: `staff-file-import` 1/1 (peak 105 MB), `owner-clicks-file-import` 1/1 (deployed processes, Chromium), `record-import` 2/2, `staff-field-preview` 5/5 (in three parallel parts; the single run hit my own 560 s limit after 3 passes).
- Unit, contract and seam: 148/148 (`file-import-plan`, `import-profile`, `record-import-csv`, `record-import-task`, `surface-runtime-contract`, `surface-runtime-seam`). Twelve architecture files: 133 pass, 4 fail, each needing a real `docker ps`, which this sandbox lacks.
- Not run: full CI, hosted runners, the other PostgreSQL files, the Playwright spec. Both new files name suite `postgres-composed-advancement` provisionally; integration assigns the shard (about 120 s and 180 s here).

## Test it yourself

1. Signed in, open **Locations**, press **Import from a file**, and choose a CSV with the headings `Code,Name,Type,Gate code` and two rows (Type: Store or Warehouse).
2. The first three columns find their fields; Gate code offers **Preview new field Gate code**. Press it, Save draft, Send for review, approve it on Decisions.
3. When it is live, import the same file: all four columns match. **Check the file** shows 2 rows ready and nothing saved. **Add 2 records**.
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
- An ignored currency column is refused only against fields declared as money; the built-in price fields are plain decimals, and the column is listed as left out.
- No assistant provider is wired: today's proposals are by name and value type, not by a model.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "AI-IMPORT-S1", "base": "cacd284d75e0714d6a2b90c84a9d6dff62f288b3", "head": "b7efcba423e694b4d394a41c45b05a406de0c8aa", "changedPaths": ["apps/api/src/pilot-composition-root.ts", "apps/web/src/app-server.ts", "apps/web/src/component-registry.ts", "apps/web/src/surface-runtime.ts", "package.json", "packages/postgres-provider/src/record-file-import.ts", "packages/postgres-provider/src/record-import-jobs.ts", "packages/postgres-provider/src/record-import-rehearsal.ts", "packages/postgres-provider/src/staff-import-field.ts", "packages/runtime/src/import-profile/plan.ts", "packages/runtime/src/import-profile/profile.ts", "packages/runtime/src/record-file-import.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/AI-IMPORT-S1.expected-red.json", "test/helpers/reachability-producers.ts", "test/postgres/owner-clicks-file-import.test.ts", "test/postgres/staff-file-import.test.ts", "test/unit/file-import-plan.test.ts"], "symbols": [{"path": "packages/runtime/src/import-profile/plan.ts", "name": "proposeColumns"}, {"path": "packages/runtime/src/import-profile/plan.ts", "name": "readRows"}, {"path": "packages/postgres-provider/src/record-file-import.ts", "name": "recordFileImport"}, {"path": "packages/postgres-provider/src/staff-import-field.ts", "name": "staffImportField"}, {"path": "apps/web/src/surface-runtime.ts", "name": "renderFileImport"}]}
```
