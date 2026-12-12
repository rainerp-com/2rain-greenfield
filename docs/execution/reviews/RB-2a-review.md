VERDICT: FIX

1. **`packages/runtime/src/xlsx-writer.ts:447` — text does not always read back exactly (claim 4 is false; silent corruption).** The underscore escape consumes the closing `_` of each match, and the control-character pass at `:449` creates new `_xHHHH_` sequences after it has run.
   - `'_x0041_x0042_'` is written as `_x005F_x0041_x0042_` and reads back as `_x0041B`.
   - `'_x0041\r'` is written as `_x0041_x000D_` and reads back as `Ax000D_`.
   - The test at `test/unit/xlsx-writer.test.ts:266-274` only tries one isolated `_x0041_`, so it passes.
   - Fix: replace the first pass with `.replace(/_(?=x[0-9A-Fa-f]{4})/gu, '_x005F_')`, and add both strings above to the test.

2. **`packages/runtime/src/xlsx-writer.ts:90` and `test/unit/xlsx-writer.test.ts:203-224` — the 15-digit boundary of amendment 2 is not pinned.** Changing `MAX_SIGNIFICANT` to 16 passes every test: the 17-digit case still falls to text, and the 16-digit integer case is caught by the separate integer-digits check at `:153`. With that change `{kind:'number', value:'8.000000000000001'}` becomes a number cell, which a double reads as 8.000000000000002. Fix: add that value to the test and expect `inlineStr`.

3. **`packages/runtime/src/xlsx-writer.ts:429-438` — dates in years 0001–0099 are refused, not kept as ISO text (claim 3).** `Date.UTC` maps years 0–99 to 1900–1999, so the round-trip check fails. `{kind:'date', date:'0026-12-11'}` throws `date-value` "is not a date", and one mistyped year refuses the whole export. Fix: build the date with `new Date(0)` then `setUTCFullYear(y, m - 1, d)`, and test `'0026-12-11'` expecting text.

4. **`packages/runtime/src/xlsx-writer.ts:75-76` — the entry-name rule admits more than "only the parts this writer makes" (claim 6).** `XLSX_ENTRY_NAME` accepts `xl/..`, `_rels/..`, `xl/vbaProject.bin` and `xl/worksheets/anything`; the test at `:397-403` checks four negatives only. Fix: enumerate the exact parts (`[Content_Types].xml`, `_rels/.rels`, `xl/workbook.xml`, `xl/_rels/workbook.xml.rels`, `xl/styles.xml`, `xl/worksheets/sheet[1-9][0-9]?.xml`) and add those negatives.

5. **`packages/runtime/src/xlsx-writer.ts:105` — `maxBytes` is not validated.** `writeXlsx(sheets, { maxBytes: NaN })` makes both comparisons (`:353`, `:138`) false, so the byte budget is silently off. Fix: refuse unless it is a positive safe integer (`byte-size`), with a test.

6. **`packages/runtime/src/xlsx-writer.ts:221-257` and `:287` — "values are never JS numbers" (claim 2) holds only in the types.**
   - `{kind:'money', amount: 1234.5, currency:'CAD', scale:2}` from an untyped caller is accepted, because `DECIMAL.exec` coerces the float to a string.
   - A cell with an unknown `kind` returns `undefined` and is silently dropped as a blank cell.
   - Fix: refuse `typeof value !== 'string'` in `checkDecimal`, add a throwing `default` branch, and test both.

7. **`test/unit/xlsx-writer.test.ts` — claim 7 (I0) has no test or control.** Amendment 22 asks every packet for one. Fix: one assertion that `xlsx-writer.ts` and `stored-zip-core.ts` import nothing but each other and `node:zlib`.

8. **`docs/execution/packets/RB-2a.md:35,44-48` — the gates were not re-run in this review.** Running `node` was denied in this session, so the 11 passes and the 5/5 reds are checked by reading only.
   - Each control's `original` string occurs exactly once in its file, and the first assertion to fail carries the `expected` message.
   - The moved zip code is line-identical to the base apart from the `nameRule` parameter.
   - The date serials in the test (46367, 61, 45351) are correct, and the record's base, head and changed paths match git.
   - The packet does no money arithmetic or remainder placement, and nothing is outside its scope.
   - `CI tier: full (pending)` is not queue-eligible under AGENTS §5 until the train run is recorded.

For the owner:
The Excel writer keeps amounts exact and never lets text run as a formula, but certain unusual text (underscore-x codes next to each other or next to a control character) comes out changed in the file, so it needs one small fix before merge.
The other items are tightening — odd-year dates, a size limit that can be switched off by mistake, and two missing tests — and I could not run the tests myself here, so the fix lane should re-run them.

## Orchestrator ruling (2026-12-11)
FIX: findings 1-8 adopted (1 is silent text corruption in exported files: blocking). The fix lane runs every control and records that each reds.
