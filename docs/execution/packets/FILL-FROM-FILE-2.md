# FILL-FROM-FILE-2 — "Fill from file" on owner-built forms and pop-ups: the assistant proposes, a person saves

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Lane 2026-12-22, `packet/FILL-FROM-FILE-2` from BATCH-251L; round 2 merged BATCH-253 `3fe4ec9f6` and older-controls-254 `a970f63e3`. Tier: Critical (what a file can put on a form).
No migration. No permission or grant added or widened. Surface reader rung 120 (`LAYOUT_FILL_SURFACE_READER`) (also MENU-VISIBILITY-1's: the joiner renumbers one) and shard 154 are provisional.

## Start (what exists, what is missing, the slice)
- Exists on the base: attachments with a content check and scanner (`document-content.ts`); a form's operation contract
  (`writableFieldIds`); layouts and pop-ups in Customize. **Nothing fills a form from a file** (no `formFill` route, button or reader).
- Quarry `packet/FILL-FROM-FILE-1-*`: ported by meaning, its parser review fixed; dropped its migrations, read stage, fill log, grants and `read()`.
- Slice: files travel in the request, are checked, scanned and read in memory, then forgotten. Create and edit forms, and pop-ups.
- **For the owner:** no deployment shows the button yet. It appears once a reader (the AI provider) and a scanner for unsaved files are
  chosen; the tests use a scripted reader. Everything around those two choices is built.

## Claims
1. The assistant only proposes. The route calls no operation; the page marks values and never submits. Every filled field is marked, with the file's
   words; a person's own value is kept, the file's is offered beside it; "Undo fill" restores it. Marks survive a refused save and "Edit inputs".
2. One function decides the fields for page and route: drawn on the form, writable by its operation, not set by the server, not one that picks
   another record, not a bank or payment-terms field (GUESSED from English words of its id or label). In a pop-up, only what the person types.
3. Unsure stays empty and is named. "From file" needs proof, everything else says "Check this" and why. PDF or picture: numbers always; a date, choice
   or yes/no unless its quote states it one way ("Paid: Yes | No", "Not urgent", "[ ] Survey", part of a word prove nothing). Spreadsheet number:
   certain only with one heading, one row of values, nothing hidden, one reading, and no other currency, unit or scale named in its heading, column,
   row, title, sheet or file name or Excel number format. Any value from a total row, or another row than most of the form, says so.
4. The form, the company (the page's, proved through the person's own entry), the record on edit and the right to save are checked before the
   body is read. A file is never stored, so no request can name a file of another company.
5. The file is data: it reaches the reader as labelled parts, never in the instructions. The reader gets no tools, field ids or records.
6. Limits, refused by name: 5 files, 10 MB each, 12 MB together, 20 PDF pages; sheets 2 MB, 5 sheets, 500 rows, 64 columns, no macros or `.xls`.
7. Spreadsheet values are copied from the cell the reader names, never from the reader. Formulas are never evaluated.
8. Customize hides or shows the button per form with one more edit of the existing layout change; the drafter has the same two actions. A hidden
   form also refuses the request, and a release that hides it needs a reader that knows the choice.

## Decisions
- Two shared readers, `packages/runtime/src/file-words.mjs` (AI-IMPORT-S1 uses them too): `currenciesNamed` ("$" stays "$", never one country's) and
  `numberReadings`/`numberStyle`: "1.200" is always { dot 1.200, comma 1200 }; only one-reading numbers of its own column prove a style.
- Where "1.200" is open the reader may only choose between the two readings of the cell; the page names both. "$100" or "15%" as text stays empty.
- Several rows of values always say "Check this", also when all fields came from one row: which row is meant is the reader's guess.
- A currency each record names itself, or a plain decimal, cannot be compared: any currency the file names is named. No currency rule is decided.

## Review round 2 (REVISE): both defects confirmed, red on the merged old code (10 new tests), fixed at the cause
- Defect 1: `file-cell.ts` (the proof), the parser keeps number formats, `FillField` carries currency and unit. Defect 2: the shared number reader.
- Notes 1 to 7 fixed too: printed yes/no, denials, whole words, a saved edit is not "Not saved yet", text fields take the cell as written ("12.345"), "3 to 4 April", `2026-03`, doubts shown beside a person's own value.
- Expected values changed, all stricter: C7 (two payment rows) now says "Check this"; a converted "1.234,56" cell also keeps how it was written.

## Controls (`test/evidence/FILL-FROM-FILE-2.expected-red.json`, 39; all red and restored this round)
fill-page-never-saves, fill-bank-field-never-offered, fill-route-uses-the-form-set, fill-file-text-is-data, fill-permission-before-read,
fill-page-company-only, fill-edit-reads-the-record, fill-hidden-form-closed, fill-form-token, fill-unsure-stays-empty, fill-files-disagree,
fill-scan-verdict, fill-cell-not-model, fill-thousands-separator, fill-hidden-needs-its-reader, fill-popup-person-types, fill-popup-never-fill,
fill-date-two-readings, fill-quote-carries-value, fill-guessed-choice, fill-dotted-thousand, fill-marks-survive-refusal, fill-record-link-never-offered.
New: fill-other-currency-named, fill-excel-format-kept, fill-other-unit-named, fill-scale-named, fill-one-of-several-rows, fill-total-row-named,
fill-other-row-named, fill-dot-both-readings, fill-denied-choice, fill-both-words-printed, fill-part-of-word, fill-quote-other-currency,
fill-shared-sign-no-guess, fill-shared-number-reader, fill-form-currency-told, fill-saved-edit-is-saved.

## Gates (Node 22.22.2, PostgreSQL 16 through fake-docker)
On `907732436` or commits differing only in tests or shard numbers: typecheck, `tsconfig.build.json`, `check:boundaries`, `check:app-release`, eslint and
prettier on touched files, `regen-shared --check`: clean. PostgreSQL: `form-fill` 16 of 16, `staff-worker-wake` (the "being updated" page, after the
merge) 1 of 1. All unit files 3643 tests, 2 failed (my open record file; the shard number, since moved): 19 of 19 when run again; `compile-perf` 9 of 9.
Architecture: all 39 files; 6 tests fail because this sandbox has no real Docker and runs as root (4 `docker ps`, 2 lease); I ran three of the six on the
untouched batch and they fail there too. Controls: 39 of 39; 5 of the PostgreSQL ones ran at `4f4c642a3`, 10 and the unit ones at `66e1bd278` or later.
Not run: `check:language-coverage`, `test:performance`, browser specs, other PostgreSQL files.

## Test it yourself (about 3 minutes)
1. `node --import tsx --test test/unit/form-fill.test.ts test/unit/form-fill-sheet.test.ts test/unit/form-fill-customize.test.ts test/unit/file-words.test.ts`
2. `node --import tsx --test test/postgres/form-fill.test.ts`: the owner signs in, fills a "Site visit" made in Customize from a PDF, sees three
   marked fields, one unsure and one kept, undoes, fills again, corrects and saves; then a refused save and a pop-up.

## Follow-ups (listed, not built)
- **Owner decisions:** the AI provider that reads files, its daily limit and an on/off setting; the log of files sent to it; how an unsaved file is scanned in a deployment (the staff scanner reads stored files only).
- A form with lines (the document editor) has no button. The signed-in Builder does not open layouts yet, so hiding is on the local Customize screen and through the drafter. A pop-up cannot hide it.
- From the reviews, listed: a second upload replaces an untouched earlier value; bank words miss other languages and "Due date"; reading places are
  shared by everyone; during a go-live the fill says "The file could not be read. Try again.", not "being updated". For the joiner: rung 120 (above).
- Unit, scale and total words are lists, so an unlisted one outside brackets is not named; WHICH column is meant is shown, not proved.
- A pop-up's review page lists values without marks. A refused pop-up shows no form at all.

## Not verified
No real model has read a file. No real phone or photo was tried; pictures are covered by the existing content check. One company was open for work in the test: the refused ones were an archived company and an unknown one. Peak test database size was not measured (one release installed).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"FILL-FROM-FILE-2","base":"a970f63e3ff8cfeed98984dc830af63d17d9bdf6","head":"907732436c074ded876392d86767fe1223340e06","changedPaths":[".github/workflows/ci.yml","apps/api/src/composition-root.ts","apps/api/src/form-fill-services.ts","apps/api/src/pilot-composition-root.ts","apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/customize-screen.ts","apps/web/src/form-fill.ts","apps/web/src/ledger-styles.ts","apps/web/src/surface-client.ts","apps/web/src/surface-composition.ts","apps/web/src/surface-runtime.ts","package.json","packages/canonical-model/src/layout.ts","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/projections.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/layout-revision.ts","packages/customization/src/render.ts","packages/postgres-provider/package.json","packages/postgres-provider/src/document-content.ts","packages/postgres-provider/src/document-pdf-worker.mjs","packages/postgres-provider/src/document-sheet-worker.mjs","packages/postgres-provider/src/file-intake.ts","packages/postgres-provider/src/layout-admission.ts","packages/runtime/package.json","packages/runtime/src/file-cell.ts","packages/runtime/src/file-quote.ts","packages/runtime/src/file-read.ts","packages/runtime/src/file-table.d.mts","packages/runtime/src/file-table.mjs","packages/runtime/src/file-words.d.mts","packages/runtime/src/file-words.mjs","test/architecture/file-read-core.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/FILL-FROM-FILE-2.expected-red.json","test/fixtures/g2/language-conformance/decisions/FILL-FROM-FILE-2.json","test/helpers/fill-form-fixture.ts","test/helpers/reachability-producers.ts","test/helpers/staff-browser-fixture.ts","test/helpers/text-pdf.ts","test/helpers/xlsx-fixture.ts","test/postgres/form-fill.test.ts","test/unit/file-words.test.ts","test/unit/form-fill-customize.test.ts","test/unit/form-fill-sheet.test.ts","test/unit/form-fill.test.ts","test/unit/learn-tour.test.ts"],"symbols":[{"path":"apps/web/src/form-fill.ts","name":"createFormFillRoute"},{"path":"apps/web/src/surface-composition.ts","name":"fillableFieldIds"},{"path":"apps/web/src/surface-composition.ts","name":"resolveFormFillTarget"},{"path":"packages/runtime/src/file-read.ts","name":"admitReply"},{"path":"packages/postgres-provider/src/file-intake.ts","name":"fileIntake"},{"path":"packages/canonical-model/src/layout.ts","name":"LAYOUT_FILL_SURFACE_READER"},{"path":"packages/runtime/src/file-quote.ts","name":"quoteProof"},{"path":"packages/runtime/src/file-cell.ts","name":"numberNotes"},{"path":"packages/runtime/src/file-words.mjs","name":"currenciesNamed"},{"path":"packages/runtime/src/file-words.mjs","name":"numberReadings"}]}
```
