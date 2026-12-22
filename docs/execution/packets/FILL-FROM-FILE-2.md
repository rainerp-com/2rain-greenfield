# FILL-FROM-FILE-2 — "Fill from file" on owner-built forms and pop-ups: the assistant proposes, a person saves

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Lane 2026-12-22, `packet/FILL-FROM-FILE-2` from `origin/packet/BATCH-251L` `cacd284d7`; its three later commits (`b242149d0`, billing only) merged once before the final gates. Tier: Critical (what a file can put on a form).
No migration. No permission or grant added or widened. Surface reader rung 120 (`LAYOUT_FILL_SURFACE_READER`) and shard 179 are provisional.

## Start (what exists, what is missing, the slice)
- Exists on the base: attachments with a content check and scanner (`document-content.ts`); a form's operation contract
  (`writableFieldIds`); layouts and pop-ups in Customize. **Nothing fills a form from a file** (no `formFill` route, button or reader).
- Quarry `packet/FILL-FROM-FILE-1-*`: field set, prompt, schema, admission, spreadsheet parser and target checks were still right and are
  ported by meaning. Its open parser review (S2A items 1-5, 7, 8; 6 went with the stored file) is fixed here. Dropped: its two migrations, read stage, fill log, three granted
  functions and Anthropic `read()`, because the brief lists a new file store or provider call instead of inventing it.
- Slice: files travel in the request, are checked, scanned and read in memory, then forgotten. Create form first, then edit forms and pop-ups.
- **For the owner:** no deployment shows the button yet. It appears once a reader (the AI provider) and a scanner for unsaved files are
  chosen; the tests use a scripted reader. Everything around those two choices is built.

## Claims
1. The assistant only proposes. The route calls no operation; the page marks values and never submits. Every filled field is marked, with the file's
   words; a person's own value is kept and the file's is offered beside it; "Undo fill" restores what was there.
2. One function decides the fields for page and route: drawn on the form, writable by its operation, not set by the server, not a bank or
   payment-terms field (by the words of its id or its label). In a pop-up, only what the person types.
3. Unsure stays empty and is named: a value the reader doubts, one its quote does not hold, two files that disagree, a cell with more decimals
   than the field. The value itself never leaves the server. Fields the file does not state are named too.
4. The form, the company (the page's, proved through the person's own entry), the record on edit and the right to save are checked before the
   body is read. A file is never stored, so no request can name a file of another company.
5. The file is data: it reaches the reader as labelled parts, never in the instructions. The reader gets no tools, field ids or records.
6. Limits, refused by name: 5 files, 10 MB each, 12 MB together, 20 PDF pages; spreadsheets 2 MB, 5 sheets, 500 rows, 64 columns, no macros,
   no old `.xls`. Two readings at a time per process.
7. Spreadsheet values are copied from the cell the reader names, never from the reader. Formulas are never evaluated.
8. Customize hides or shows the button per form with one more edit of the existing layout change; the drafter has the same two actions. A hidden
   form also refuses the request, and a release that hides it needs a reader that knows the choice.

## Decisions
- One answer, not a stream: a disagreement between files is only known at the end. More than 20 pages is refused, not cut to the first 20.
- "1,200" in a CSV stays text unless its column proves a decimal comma. Sheet names over 31 characters are refused.
- Small edits outside the topic: both composition roots (one optional service), the PDF worker prints its page count, form labels moved into one
  function (`formFieldLabels`), the staff test fixture takes `formFill`, `learn-tour` lists the three buttons.

## Controls (`test/evidence/FILL-FROM-FILE-2.expected-red.json`, 17; each red for its declared reason and restored in the sandbox)
fill-page-never-saves, fill-bank-field-never-offered, fill-route-uses-the-form-set, fill-file-text-is-data, fill-permission-before-read,
fill-page-company-only, fill-edit-reads-the-record, fill-hidden-form-closed, fill-form-token, fill-unsure-stays-empty, fill-files-disagree,
fill-scan-verdict, fill-cell-not-model, fill-thousands-separator, fill-hidden-needs-its-reader, fill-popup-person-types, fill-popup-never-fill.

## Gates (Node 22.22.2, PostgreSQL 16 through fake-docker)
On the merged tree `e7f31ab3a`: typecheck, eslint and prettier on touched files clean; `regen-shared --check` current; `form-fill.test.ts` (PostgreSQL)
11 of 11, 10 subtests; touched unit files, `customization` and `learn-tour` 159 of 159.
Before the merge (`a42aba65b` unless named): all 17 controls; compiler, agent and four architecture files 403 of 403; `check:app-release`, `check:boundaries`
and `tsc -p tsconfig.build.json` clean. Earlier commits of this lane: the 263 unit-core files, 2994 of 2996, both failures fixed or explained and rerun green
(`learn-tour`; `record-import-task`, which refuses an uncommitted tree); web contract and `document-http` 92 of 92; `customization-equipment-upgrade` and
`staff-owner-seat-journey` (PostgreSQL) green; 20 architecture files 205 of 211. The six reds need a real `docker ps` or a folder root cannot
write (BATCH-251L names the same six). The compiled file intake was loaded from `dist` with the production resolver and read a CSV.
Not run: `check:language-coverage` as a whole (needs CI's run id; its preflight test is green), `test:performance`, browser specs.

## Test it yourself (about 3 minutes)
1. `node --import tsx --test test/unit/form-fill.test.ts test/unit/form-fill-sheet.test.ts test/unit/form-fill-customize.test.ts`
2. `node --import tsx --test test/postgres/form-fill.test.ts`: the owner signs in, fills a "Site visit" made in Customize from a PDF, sees three
   marked fields, one unsure and one kept, undoes, fills again, corrects and saves; then a pop-up.

## Follow-ups (listed, not built)
- **Owner decisions:** the AI provider that reads files, its daily limit and an on/off setting; the log of files sent to it; how an unsaved file is
  scanned in a deployment (the staff scanner reads stored files only).
- Links to other records are not filled. A form with lines (the document editor) has no button, and Customize layouts do not cover such a form.
- The signed-in Builder does not open layouts yet, so hiding is on the local Customize screen and through the drafter. A pop-up cannot hide it.
- Marks are lost when a refused save redraws the form; the values stay. Filled values are not shown as they are read.
- `import-profile/file-table.ts` states a subset of this parser's table and can now re-export it (AI-IMPORT-S1's file).

## Not verified
No real model has read a file. No real phone or photo was tried; pictures are covered by the existing content check. One company was open for
work in the test: the refused ones were an archived company and an unknown one. Peak test database size was not measured (one release installed).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"FILL-FROM-FILE-2","base":"b242149d0047c6d04523366251aa32a676163f60","head":"e7f31ab3ae4884be2fd23e11f93f66b0f8a5ca4d","changedPaths":[".github/workflows/ci.yml","apps/api/src/composition-root.ts","apps/api/src/form-fill-services.ts","apps/api/src/pilot-composition-root.ts","apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/customize-screen.ts","apps/web/src/form-fill.ts","apps/web/src/ledger-styles.ts","apps/web/src/surface-client.ts","apps/web/src/surface-composition.ts","apps/web/src/surface-runtime.ts","package.json","packages/canonical-model/src/layout.ts","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/projections.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/layout-revision.ts","packages/customization/src/render.ts","packages/postgres-provider/package.json","packages/postgres-provider/src/document-content.ts","packages/postgres-provider/src/document-pdf-worker.mjs","packages/postgres-provider/src/document-sheet-worker.mjs","packages/postgres-provider/src/file-intake.ts","packages/postgres-provider/src/layout-admission.ts","packages/runtime/package.json","packages/runtime/src/file-read.ts","packages/runtime/src/file-table.d.mts","packages/runtime/src/file-table.mjs","test/architecture/file-read-core.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/FILL-FROM-FILE-2.expected-red.json","test/fixtures/g2/language-conformance/decisions/FILL-FROM-FILE-2.json","test/helpers/fill-form-fixture.ts","test/helpers/reachability-producers.ts","test/helpers/staff-browser-fixture.ts","test/helpers/text-pdf.ts","test/helpers/xlsx-fixture.ts","test/postgres/form-fill.test.ts","test/unit/form-fill-customize.test.ts","test/unit/form-fill-sheet.test.ts","test/unit/form-fill.test.ts","test/unit/learn-tour.test.ts"],"symbols":[{"path":"apps/web/src/form-fill.ts","name":"createFormFillRoute"},{"path":"apps/web/src/surface-composition.ts","name":"fillableFieldIds"},{"path":"apps/web/src/surface-composition.ts","name":"resolveFormFillTarget"},{"path":"packages/runtime/src/file-read.ts","name":"admitReply"},{"path":"packages/postgres-provider/src/file-intake.ts","name":"fileIntake"},{"path":"packages/canonical-model/src/layout.ts","name":"LAYOUT_FILL_SURFACE_READER"}]}
```
