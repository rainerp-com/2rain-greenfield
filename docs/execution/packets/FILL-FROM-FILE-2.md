# FILL-FROM-FILE-2 — "Fill from file" on owner-built forms and pop-ups: the assistant proposes, a person saves

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Lane 2026-12-22, `packet/FILL-FROM-FILE-2` from BATCH-251L; round 2 merged BATCH-253 `3fe4ec9f6` and older-controls-254 `a970f63e3`. Tier: Critical (what a file can put on a form).
No migration. No permission or grant added or widened. Surface reader rung 120 (`LAYOUT_FILL_SURFACE_READER`) (also MENU-VISIBILITY-1's: the joiner renumbers one) and shard 154 are provisional.

## Start (what exists, what is missing, the slice)
- Exists: attachments with a content check and scanner; a form's `writableFieldIds`; layouts and pop-ups in Customize. **Nothing fills a form from a file.** Slice: read in
  memory, then forgotten; create and edit forms, pop-ups.
- **For the owner:** no deployment shows the button yet. It appears once an AI provider and a scanner for unsaved files are chosen; tests use a scripted reader.

## Claims
1. The assistant only proposes. The route calls no operation; the page marks values and never submits. Every filled field is marked, with the file's
   words; a person's own value is kept, the file's is offered beside it; "Undo fill" restores it. Marks survive a refused save and "Edit inputs".
2. One function decides the fields for page and route: drawn on the form, writable by its operation, not set by the server, not one that picks
   another record, not a bank or payment-terms field (GUESSED from English words of its id or label). In a pop-up, only what the person types.
3. Unsure stays empty and is named. A value reads "From file" only when ALL is shown, by one function for every kind of field and file (`file-proof.ts`);
   everything else says "Check this" and why: (a) every word of its heading (in a file of names and values: of the row's name) is of the field's label,
   currency or unit; (b) the reader's answer is the cell; (c) it reads one way, and nothing beside or above it may say what it counts; (d) the upload
   holds one place: one file, one sheet or page, one row, nothing hidden. Numbers from a PDF or picture are never certain.
4. The form, the company (the page's, proved through the person's own entry), the record on edit and the right to save are checked before the
   body is read. A file is never stored, so no request can name a file of another company.
5. The file is data: it reaches the reader as labelled parts, never in the instructions. The reader gets no tools, field ids or records.
6. Limits, refused by name: 5 files, 10 MB each, 12 MB together, 20 PDF pages; sheets 2 MB, 5 sheets, 500 rows, 64 columns, no macros or `.xls`.
7. Spreadsheet values are copied from the cell the reader names, never from the reader. Formulas are never evaluated.
8. Customize hides or shows the button per form with one more edit of the existing layout change; the drafter has the same two actions. A hidden
   form also refuses the request, and a release that hides it needs a reader that knows the choice.

## Decisions
- Two shared readers, `packages/runtime/src/file-words.mjs` (AI-IMPORT-S1 uses them too; "1,00,000" is 100000): `currenciesNamed` ("$" stays "$", never one country's) and
  `numberReadings`/`numberStyle`: "1.200" is always { dot 1.200, comma 1200 }; only one-reading numbers of its own column prove a style.
- Where "1.200" is open the reader may only choose between the two readings of the cell; the page names both. "$100" or "15%" as text stays empty.
- Several rows, sheets, pages or files: nothing is certain, because the page has no way yet to let the person choose the row.
- Stricter than the ruling's letter, all marks only: a yes/no needs the WHOLE label ("Paid" is no proof for "Not paid"); "Fee" is a guess when the form
  has two fees; a column beside a number that is not a field of the form is named ("Basis: weekly"); a day without a time never states midnight.
- A currency each record names itself, or a plain decimal, cannot be compared: any currency the file names is named. No currency rule is decided.

## Review round 4 (REVISE): the three holes confirmed (5 new tests in `form-fill-proof.test.ts` red on `a331d07f7`), closed; the rule is unchanged
- (1) In a two-column sheet a value of the LEFT column is a cell of a table and its rows are counted. A value of the right column is read by the name beside it
  only while every row below the first is a name: it shares a word with a field the form draws, or ends in ":". Otherwise the odd row is named.
- (2) A text above a list's value is named unless the fill really took it as the value of the field beside it ("Weekly", "Grams", "Cents").
- (3) The page passes the label, currency and unit of every field the form or pop-up draws (pickers, calculated, bank): for judging headings only. The reader never
  hears of them. A column that is such a field no longer marks the figures of its row (review note 1a). A field a layout leaves out is not known.

## Controls (`test/evidence/FILL-FROM-FILE-2.expected-red.json`, 50; all 50 red and restored at `2b43e2408`)
fill-page-never-saves, fill-bank-field-never-offered, fill-route-uses-the-form-set, fill-file-text-is-data, fill-permission-before-read,
fill-page-company-only, fill-edit-reads-the-record, fill-hidden-form-closed, fill-form-token, fill-unsure-stays-empty, fill-files-disagree,
fill-scan-verdict, fill-cell-not-model, fill-thousands-separator, fill-hidden-needs-its-reader, fill-popup-person-types, fill-popup-never-fill,
fill-date-two-readings, fill-quote-carries-value, fill-guessed-choice, fill-dotted-thousand, fill-marks-survive-refusal, fill-record-link-never-offered.
Round 2: fill-other-currency-named, fill-excel-format-kept, fill-other-unit-named, fill-scale-named, fill-one-of-several-rows, fill-total-row-named,
fill-other-row-named, fill-dot-both-readings, fill-denied-choice, fill-both-words-printed, fill-part-of-word, fill-quote-other-currency,
fill-shared-sign-no-guess, fill-shared-number-reader, fill-form-currency-told, fill-saved-edit-is-saved.
Round 3: fill-heading-unknown-word and fill-list-row-name (a), fill-answer-is-the-cell (b), fill-unit-beside-named (c), fill-one-place-only (d),
fill-currency-reader-bounded.
Round 4: fill-two-column-table-counted (1), fill-list-every-row-a-name (1), fill-heading-above-list-values (2), fill-heading-of-another-drawn-field (3),
fill-form-sends-every-name (3, PostgreSQL). Same mutation, moved line only: fill-route-uses-the-form-set, fill-form-currency-told.

## Gates (Node 22.22.2, PostgreSQL 16 through fake-docker)
On `2b43e2408`: typecheck, `tsconfig.build.json`, `check:boundaries`, `check:app-release`, eslint and prettier on touched files, `regen-shared --check`: clean.
PostgreSQL: `form-fill` 17 of 17. Architecture: 409 tests, 403 pass; the same 6 as in rounds 2 and 3 fail because this sandbox has no real Docker and runs as root.
Unit: 3562 of 3562, and `compile-perf-combined` on its own 5 of 5. Not run: `check:language-coverage`, `test:performance`, browser specs, other PostgreSQL files.

## Test it yourself (about 3 minutes)
1. `node --import tsx --test test/unit/form-fill.test.ts test/unit/form-fill-proof.test.ts test/unit/form-fill-sheet.test.ts test/unit/form-fill-customize.test.ts test/unit/file-words.test.ts`
2. `node --import tsx --test test/postgres/form-fill.test.ts`: the owner signs in, fills a "Site visit" made in Customize from a PDF, sees three
   marked fields, one unsure and one kept, undoes, fills again, corrects and saves; then a refused save and a pop-up.
## Follow-ups (listed, not built)
- **Owner decisions:** the AI provider that reads files, its daily limit and an on/off setting; the log of files sent to it; how an unsaved file is scanned in a deployment (the staff scanner reads stored files only).
- A form with lines (the document editor) has no button. The signed-in Builder does not open layouts yet, so hiding is on the local Customize screen and through the drafter. A pop-up cannot hide it; its review page lists values without marks, and a refused one shows no form.
- From the reviews: a second upload replaces an untouched earlier value; bank words miss other languages and "Due date"; reading places are shared by everyone; during a go-live the fill says "The file could not be read. Try again.", not "being updated". For the joiner: rung 120 (above).
- Sheet and file names are judged by the word lists only ("Weekly.csv" is not named); a text field does not look at an Excel currency format. A PDF's quote and page are the reader's own words: code compares them with the field, not with the PDF. Letting the person choose the row is not built.
- Rare, from round 4 and listed only: a list's own name taken as a value ("Fee" as Name); a reader that takes the heading "Weekly" itself as Description; review
  notes 1b, 1c and 2 to 7 (a harmless title or an unfilled line above marks a list; `KG` against kg; a date column without a heading; an option's internal id in a cell; others).

## Not verified
No real model has read a file. No real phone or photo was tried; pictures are covered by the existing content check. One company was open for work in the test: the refused ones were an archived company and an unknown one. Peak test database size was not measured (one release installed).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"FILL-FROM-FILE-2","base":"a970f63e3ff8cfeed98984dc830af63d17d9bdf6","head":"2b43e2408d61779a6c9c86db49f7263b1470dfce","changedPaths":[".github/workflows/ci.yml","apps/api/src/composition-root.ts","apps/api/src/form-fill-services.ts","apps/api/src/pilot-composition-root.ts","apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/customize-screen.ts","apps/web/src/form-fill.ts","apps/web/src/ledger-styles.ts","apps/web/src/surface-client.ts","apps/web/src/surface-composition.ts","apps/web/src/surface-runtime.ts","package.json","packages/canonical-model/src/layout.ts","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/projections.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/layout-revision.ts","packages/customization/src/render.ts","packages/postgres-provider/package.json","packages/postgres-provider/src/document-content.ts","packages/postgres-provider/src/document-pdf-worker.mjs","packages/postgres-provider/src/document-sheet-worker.mjs","packages/postgres-provider/src/file-intake.ts","packages/postgres-provider/src/layout-admission.ts","packages/runtime/package.json","packages/runtime/src/file-cell.ts","packages/runtime/src/file-proof.ts","packages/runtime/src/file-quote.ts","packages/runtime/src/file-read.ts","packages/runtime/src/file-table.d.mts","packages/runtime/src/file-table.mjs","packages/runtime/src/file-words.d.mts","packages/runtime/src/file-words.mjs","test/architecture/file-read-core.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/FILL-FROM-FILE-2.expected-red.json","test/fixtures/g2/language-conformance/decisions/FILL-FROM-FILE-2.json","test/helpers/fill-form-fixture.ts","test/helpers/reachability-producers.ts","test/helpers/staff-browser-fixture.ts","test/helpers/text-pdf.ts","test/helpers/xlsx-fixture.ts","test/postgres/form-fill.test.ts","test/unit/file-words.test.ts","test/unit/form-fill-customize.test.ts","test/unit/form-fill-proof.test.ts","test/unit/form-fill-sheet.test.ts","test/unit/form-fill.test.ts","test/unit/learn-tour.test.ts"],"symbols":[{"path":"apps/web/src/form-fill.ts","name":"createFormFillRoute"},{"path":"apps/web/src/surface-composition.ts","name":"fillableFieldIds"},{"path":"apps/web/src/surface-composition.ts","name":"resolveFormFillTarget"},{"path":"packages/runtime/src/file-read.ts","name":"admitReply"},{"path":"packages/postgres-provider/src/file-intake.ts","name":"fileIntake"},{"path":"packages/canonical-model/src/layout.ts","name":"LAYOUT_FILL_SURFACE_READER"},{"path":"packages/runtime/src/file-quote.ts","name":"quoteProof"},{"path":"packages/runtime/src/file-cell.ts","name":"numberNotes"},{"path":"packages/runtime/src/file-words.mjs","name":"currenciesNamed"},{"path":"packages/runtime/src/file-words.mjs","name":"numberReadings"},{"path":"packages/runtime/src/file-proof.ts","name":"cellNotes"},{"path":"packages/runtime/src/file-proof.ts","name":"aboveNotes"}]}
```
