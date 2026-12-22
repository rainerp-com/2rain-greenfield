# RB-2a — one pure Excel (.xlsx) writer for report export and imports: typed, exact, formula-safe, same bytes every time

Status: AMENDED (fix round done; full CI rides a train)
CI tier: full (pending)
Not Critical by pathspec (no migration, grant SQL, rung or trust path). No wiring: nothing calls the writer yet
(RB-2b wires export and the receipt `format`). Design: `docs/design-notes/REPORT-BUILDER.md` §2.5 on
`origin/packet/REPORT-BUILDER-DESIGN`, as amended by its design read (amendments 1, 2, 3, 22) and the 2026-12-11
ruling (one Excel writer serves reports and imports). Base `origin/packet/TRAIN-3` `5ea65f0f`. Stops: none.

## Claims
1. `writeXlsx(sheets, { maxBytes })` in `packages/runtime/src/xlsx-writer.ts` is the one XLSX writer (amendment 3):
   pure, no dependency, no clock; the same rows give the same bytes. `runtime` is importable by provider and apps.
2. Values are never JS numbers, at run time as in the types (a number, a non-string or an unknown kind is refused,
   never coerced or dropped): money (`amount`, `currency`, `scale`), numbers and dates arrive as decimal or ISO
   strings. A numeric cell carries the input's own digits, and only when a double carries them exactly (at most 15
   significant digits, below 1e15; `8.000000000000001` is text); otherwise the cell is text with the exact digits (amendment 2). Cents are exact.
3. Money has its currency format (`#,##0.00 "CAD"`, per scale); a date is its Excel serial with `yyyy-mm-dd`
   (before 1900-03-01, including years 0001-0099, ISO text). More decimals than the scale is refused, never rounded.
4. Text is always an inline string, never a formula; text starting with = + - @, tab or CR also carries the
   quote-prefix style, so editing the cell keeps it text. XML, control characters and `_xHHHH_` read back exactly: any `_`
   before `xHHHH` is written `_x005F_`, so no escape is consumed or created (property test, 3 000 fixed-seed strings).
5. Refused by name (`XlsxRefusal.limit`), before any byte: sheet count 1-32, sheet name (1-31 characters, no
   `\ / ? * [ ] :` or control characters, no edge apostrophe, not "History"), duplicate name ignoring case,
   1 048 576 rows, 16 384 columns, 32 767 characters, byte size (default 2 MiB; `maxBytes` a positive safe
   integer), cell kind, bad decimal, scale, currency, date.
6. The stored-zip core moves to `packages/runtime/src/stored-zip-core.ts` with a per-caller entry-name rule
   (amendment 1). The receipt bundle keeps its flat rule `[A-Za-z0-9._-]` and its bytes; the XLSX rule admits only
   the parts this writer makes (the five fixed parts and `xl/worksheets/sheet1..32.xml`). `postgres-provider/src/stored-zip.ts` keeps its exports.
7. I0 (amendment 22): the writer takes rows and returns bytes; it reads and writes no table; a test pins its imports to
   `./stored-zip-core.js` and `node:zlib`.

## Decisions (one line each)
- Writer lives in `runtime`, not `postgres-provider`: imports (AI-IMPORT, INTEGRATIONS INT-4) and export both reach it.
- Text is inline strings (no shared-strings part): one less part, no index to corrupt; the design asked for it.
- Dates are civil dates only; a timestamp kind is left to RB-2b if the report needs one.
- No header styling, column widths or docProps (no timestamps there); RB-2b may add them deterministically.
- The 32-sheet cap keeps entries under the zip reader's 64; one sheet per currency plus "Report" fits.

## Controls (test/evidence/RB-2a.expected-red.json; `--run` reproduced 13/13 on `d877efa8`)
- `xlsx-text-never-formula` -> C1: a formula-lead text written as `<f>` is caught.
- `xlsx-formula-quote-prefix` -> formula-lead text without the quote prefix is caught.
- `xlsx-money-exact` -> amendment 2: a 17-digit sum written as a number cell is caught.
- `xlsx-date-serial` -> a date written one day off is caught.
- `receipt-bundle-flat-names` -> amendment 1: widening the receipt rule to admit `/` is caught.
- Fix round (review findings 1-7): `xlsx-text-roundtrip-escape` (escape only before `xHHHH_`: `"_x0041\r"` reads
  back `Ax000D_`), `xlsx-money-16-digits` (15 -> 16), `xlsx-date-early-years` (Date.UTC back), `xlsx-entry-names-exact`
  (worksheet part widened), `xlsx-max-bytes-validated`, `xlsx-values-never-js-numbers`, `xlsx-unknown-kind-refused`,
  `xlsx-i0-imports` (`import 'node:fs'` added) — each red in its one named test for its stated reason.

## Gates
Fix round, local on `d877efa8` (full clone): typecheck, eslint (`packages/runtime`, `stored-zip.ts`, the test),
prettier (changed files), `check:boundaries`, `check:expected-red` validate (1925 entries) and `--run` 13/13,
`regen-shared` (nothing to regenerate; `--check` current), the writer test 16 pass, `test:unit` 1558/1558.
Build round, local on `7920e36a`: typecheck, eslint (changed files and `packages/runtime`), prettier (changed files),
`check:boundaries`, `check:expected-red` (validate), `regen-shared --check`, the new test (11 pass) and
`signature-receipt.test.ts` green. `test:unit` 1448/1469 in the shallow clone; the 21 reds were all `git show
<older commit>` (history fixtures); after `git fetch --unshallow` their 10 files pass 208/208. `check-records` green
(build-mode warning on line 4, whose wording the packet prescribes). Full CI: pending, rides a train.
LibreOffice (headless) opens the demo workbook: formula text stays text, amounts and dates are typed.

## Test it yourself
1. `node --import tsx --test test/unit/xlsx-writer.test.ts` — 16 pass; each opens the file it wrote.
2. Write a file and open it in Excel or LibreOffice:
   ```
   node --import tsx -e "import('./packages/runtime/src/xlsx-writer.ts').then(({writeXlsx})=>require('fs').writeFileSync('rb2a.xlsx',writeXlsx([{name:'CAD',rows:[[{kind:'text',text:'Customer'},{kind:'text',text:'Amount'},{kind:'text',text:'Due'}],[{kind:'text',text:'=HYPERLINK(\"x\")'},{kind:'money',amount:'1234.50',currency:'CAD',scale:2},{kind:'date',date:'2026-12-11'}],[{kind:'text',text:'Big'},{kind:'money',amount:'1234567890123.4567',currency:'CAD',scale:4},null]]}])))"
   ```
   Expect: A2 shows `=HYPERLINK("x")` as text; B2 is the number 1,234.50 CAD; C2 is the date 2026-12-11; B3 is the
   text 1234567890123.4567 (exact digits). Running it twice gives identical bytes (`sha256sum rb2a.xlsx`).
3. `bash scripts/check-expected-red.sh --run xlsx-money-exact` — one red reproduced and restored.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"RB-2a","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"d877efa8a64dfaf84b59694d15ab240cacdc7a84","changedPaths":["package.json","packages/postgres-provider/src/stored-zip.ts","packages/runtime/src/stored-zip-core.ts","packages/runtime/src/xlsx-writer.ts","test/architecture/repository-hygiene.test.ts","test/evidence/RB-2a.expected-red.json","test/helpers/reachability-producers.ts","test/unit/xlsx-writer.test.ts"],"symbols":[{"path":"packages/runtime/src/xlsx-writer.ts","name":"writeXlsx"},{"path":"packages/runtime/src/xlsx-writer.ts","name":"exactNumericText"},{"path":"packages/runtime/src/stored-zip-core.ts","name":"writeStoredZipEntries"},{"path":"packages/postgres-provider/src/stored-zip.ts","name":"readStoredZip"}]}
```
