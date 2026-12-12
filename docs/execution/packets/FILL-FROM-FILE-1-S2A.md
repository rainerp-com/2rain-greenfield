# FILL-FROM-FILE-1-S2A — "Fill from file" reads CSV and Excel by code: one parser, one FileTable, cells copied exactly

Status: BUILT (gates green locally; full CI rides a train)
CI tier: pending full

Tier Critical (`db/migrations/**`, `.github/` shard line). Base `origin/packet/FILL-FROM-FILE-1-S1` `3ca361045` (unmoved at the
final push); branch `packet/FILL-FROM-FILE-1-S2A`. Design: `docs/design-notes/FILL-FROM-FILE.md` §4, §5, §8 (A14, A15, A19, A20).
One migration, **0154** (was 0139; after S1's 0153). Shard **89** (was 78; 78 stays reserved, S1 is 88). Stops: none.

**For the owner:** the **Fill from file** button now also takes a CSV or an Excel workbook (.xlsx). The app reads the sheet
itself (the AI never does the arithmetic or copies digits): the AI only says which cell holds which field, and the app copies
that cell's exact value. Hover shows the sheet and cell. A cell with more decimals than the field takes is shown unrounded and
marked "Check this". Too-big files, more than 5 sheets, 500 rows or 64 columns, macro workbooks, old .xls files, password-protected
files and CSVs that are not UTF-8 are refused with a sentence that names the reason. A spreadsheet is read, never attached.

## Claims
1. One parser, `packages/runtime/src/file-table.mjs` (types `file-table.d.mts`), for CSV and XLSX into the generic `FileTables`
   shape (sheet, sheetIndex, headerRow, columnCount, rows of typed cells, skipped rows/columns/sheets); AIM-1b's provisional
   shape is a subset (same five kinds, `row`, `headerRow`), so AIM-1a/1b and INT-4 re-export it. Limits are a parameter (A14).
2. It runs in `document-sheet-worker.mjs` under `prlimit` (1 GiB, 4 s CPU, no core), `--jitless`, empty environment, stdin and
   stdout only, a 5 s clock; staging parses (refusal by name before anything is stored), the read re-parses the scanned bytes.
3. Refused by name: over 2 MiB, more than 5 sheets, a value beyond row 500 or column 64, a ZIP directory declaring over 50 MiB
   unpacked (before any part is unpacked; each part inflates capped at its declared size, CRC checked), over 1000 parts, macros
   (VBA part, macro-enabled or binary type), old/encrypted OLE files, encrypted ZIP parts, a DTD or undefined entity, a CSV not
   in UTF-8 (UTF-16, UTF-32, Windows-1252/Latin-1 or binary named), too slow or too large to parse (`tooComplex`).
4. Nothing is evaluated: a formula is its cached value; none cached → empty, "a formula with no saved value".
5. Exact: XLSX numbers are the stored double in shortest round-trip decimals, never exponent or display text; CSV numbers as
   written; dates under the workbook's 1900 (with the 1900-02-29 day) or 1904 epoch; percent is the stored fraction; merged
   cells keep the top-left only; hidden sheets, rows and columns are skipped and listed.
6. C7: with a spreadsheet the schema gains `cell`; the model names `<sheet>!<cell>`; `admitCell` copies that cell's value in the
   field's own spelling, drops anything without a readable visible cell, and flags (never rounds) excess decimals.
7. A15: only a `read` stage may hold CSV/XLSX (0154 CHECK `document_stage_content_type`); blobs and `validateDocumentContent`
   stay PDF/JPEG/PNG. The model sees the tables as text (≤ 120,000 characters a fill; a cut sheet is named in a notice).
8. Company and tenant: a stage from another company never fills this company's form (route scope check); another tenant or
   environment never reads the stage (`read_read_stage`'s binding).

## Decisions
- Parser dependency: **none**; in-tree code on `node:zlib` (Node 22, pinned by engines), so no third-party code parses customer
  files. Plain `.mjs`: the worker is bare `node --jitless`, with no TypeScript loader.
- Owner settings unchanged from S1 at the design's Recommended values: send files to the provider on, default model Haiku.
- Text counts as CSV only when its name (.csv/.tsv) or type says so (TXT is S5b); Windows' `application/vnd.ms-excel` for a .csv is
  accepted. A number with a leading zero ("007") stays text (an identifier).
- Row and column limits count cells holding values (formatting far down is not data); hidden cells count.
- Macro-enabled workbooks are refused, not read with macros ignored; an error cell is empty with note `error`.
- Excel day 60 and time-only serials stay numbers. Spreadsheet values are never `readByAi` (read by code).
- Lines, Import offer and item links stay out (s2b, s3). Shard 78 new; `run-matrix.sh` gains 77 (missing on the base) and 78.
- Bridges: DOCS-1's prlimit control text kept unique (constant); `CLASSIFIED` 680 → 684 (the base read 683).

## Controls (`test/evidence/FILL-FROM-FILE-1-S2A.expected-red.json`, 28; each reproduced red and restored with `expected-red.mjs`)
Limits: file size, rows (+ worker pass-through), columns, sheets, unpacked, parts. Nothing runs: macro part, macro type, formula
cached-only, no-cache note, DTD, entity, .xls, encrypted ZIP. Encoding: legacy, UTF-16. Exact: no exponent, 1904, 1900 leap,
merged, hidden sheet/row (3 kills)/column, scale flagged. C7 unit (3 kills) and end to end (2 kills); read-only CHECK; company.
No control: the tenant read (tenant, environment and fence each refuse, so no one-term mutation reds) and the worker's limits
(CPU and clock each stop it); both are tests.

## Gates (local, Node 22, PostgreSQL 16 via the fake-docker recipe, C collation)
- `pnpm typecheck`, `pnpm lint`, `pnpm format`: clean. `check:language-coverage`: PASS (4839 obligations).
- `test/postgres/form-fill-sheet.test.ts` 6/6 (5 subtests, 73 s locally; shard 78 estimate 200 s). S1's `form-fill.test.ts` rerun on this tip: 14/14 (149 s).
- `test:unit` 1467/1467 (form-fill-sheet 39/39); controls 28/28 at `75a517c59`; snapshot regenerated (one CHECK), replay unchanged.
- S1 train-drop merge (`fe72367d1`, `d4f869cd6`; no rebase): the S2A changes sit on S1's seam shape (accept list and status in
  `renderFillButton`, `surface-composition.ts`; cells and sheet notices in the route; sheet/cell on the server-rendered mark).
  `regen-shared --after-merge`: 0139 → 0154; snapshot regenerated under C (only 0154's CHECK). On `2609e7db8`: typecheck, eslint,
  prettier clean; test:unit 1936/1936; seam 0; test:architecture 368/374 (S1's 6 sandbox reds); check:schema PASS (154);
  PostgreSQL form-fill-sheet 6/6, form-fill 15/15; sheet-read-only-check, sheet-company-boundary, sheet-c7-end-to-end red.

## Test it yourself
1. `node --import tsx --test test/unit/form-fill-sheet.test.ts` (39 tests, seconds): every refusal, every exactness rule.
2. With Docker or the fake-docker recipe: `node --import tsx --test test/postgres/form-fill-sheet.test.ts` (about 2 minutes).
3. Live: demo with `NORTH_STAR_AGENT_KEY_FILE`; open Vendor payments → New → **Fill from file** and drop a small .xlsx with
   "Amount" in B1 and 1234.5 in B2: Amount fills with exactly 1234.5, hover says "sheet …, cell B2". Drop a CSV saved as ANSI
   (Windows-1252): the sentence names the encoding. Leave the page: nothing was saved.

## Filed
- Base reds, not this slice's: eight FILES-STAGING-1 controls point at 0136 functions 0138 redefines (`expected-red-live-target`);
  `repository-hygiene`'s matrix-lock test needs `docker ps` (fails identically at the base here).
- Owed: s2b (lines, Import offer), s5 eval "right cell" cases; AI-EMPLOYEE S5b and AIM-1a re-export `FileTables`.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"FILL-FROM-FILE-1-S2A","base":"3ca361045d20350c2edd043b7141f65b95b740ff","head":"75a517c5980525a111880dc90271a2b14279e6e4","changedPaths":[".github/workflows/ci.yml","apps/web/src/form-fill.ts","apps/web/src/surface-client.ts","db/migrations/0154_form_fill_read_spreadsheets.sql","db/schema.snapshot.json","package.json","packages/postgres-provider/package.json","packages/postgres-provider/src/document-content.ts","packages/postgres-provider/src/document-sheet-worker.mjs","packages/postgres-provider/src/file-read-store.ts","packages/runtime/src/file-read.ts","packages/runtime/src/file-table.d.mts","packages/runtime/src/file-table.mjs","scripts/run-matrix.sh","test/architecture/expected-red-live-target.test.ts","test/architecture/file-read-core.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/test-reachability.test.ts","test/evidence/FILL-FROM-FILE-1-S2A.expected-red.json","test/helpers/reachability-producers.ts","test/helpers/xlsx-fixture.ts","test/postgres/form-fill-sheet.test.ts","test/unit/form-fill-sheet.test.ts"],"symbols":[{"path":"packages/runtime/src/file-table.mjs","name":"readFileTables"},{"path":"packages/runtime/src/file-table.mjs","name":"detectSpreadsheet"},{"path":"packages/runtime/src/file-table.mjs","name":"FILE_TABLE_LIMITS"},{"path":"packages/runtime/src/file-read.ts","name":"cellFieldValue"},{"path":"packages/runtime/src/file-read.ts","name":"locateCell"},{"path":"packages/runtime/src/file-read.ts","name":"spreadsheetTexts"},{"path":"packages/postgres-provider/src/document-content.ts","name":"readSpreadsheet"},{"path":"packages/postgres-provider/src/document-content.ts","name":"validateReadContent"},{"path":"test/postgres/form-fill-sheet.test.ts","name":"FORM_FILL_SHEET_TEST"}]}
```
