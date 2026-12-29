# EXCEL-OUT-1 — whatever can be had as CSV can be had as a real Excel file

Status: BUILT
CI tier: pull request

Base packet/BATCH-286 a36a68b1f6. Critical paths touched: none. **No new right, role, grant, migration or package.**
**Blocks (rule zero):** the list block, the two report engines, the general press-with-a-file and the one writer
(`xlsx-writer.ts`), widened. A company gets Excel wherever it already gets CSV, on any record type. No page added.

## Claims
1. List exports (built-in, company-made, engine sources, file views), grouped and source reports, the tax report
   and a press that answers with a file offer Excel. One place makes it: `excel-file.ts`.
2. Rows are built once as typed cells; the CSV is their text, so its bytes are as before. One change: a report
   grouped by a number field no longer puts a ' before a negative key.
3. Figures are numbers with their decimals, money carries its currency, days are dates, moments are the clock of
   the company's calendar (UTC without one), yes/no and choices are the page's words, texts and codes stay text.
4. A text beginning = + - @ is never a formula (CSV already guarded it).
5. Same query, rows, rights, company and withheld columns as the CSV. A report's Excel file stores the same
   issuance receipt, with format xlsx and the digest of its bytes, under the same action.
6. Second sheet "About": title, company, made, zone, view, search, filters, what is left out.

## Limits and cost
Rows as CSV: a list up to its export limit (5,000; an engine's list 10,000), said on the page as before; a report
only if its CSV fits 2 MiB; a tax figure 500 rows. A text over 32,767 characters is cut and says so.
10,000 rows x 12 columns: 0.7 s cells and 0.4 s file, 7.8 MB (CSV 1.4 MB), process memory up about 180 MB.

## Gates (in the sandbox)
- types (both projects), eslint, prettier, `regen-shared --check`, `check-expected-red`: clean.
- `test/unit/excel-file`, `xlsx-writer`: 21 of 21. The 79 unit files that import a changed module: 1019 pass,
  1 fail (link-set-later, fails the same on the base).
- PostgreSQL: excel-out, report-days 10/10, ledger-file-button, ledger-file 13/13, bank-file 5/5, declared-list,
  report-company-reader-invoice-report, tax-report-clicks 7/7, source-report-clicks, by-name-narrows-holders.
- integration/surface-data-binding 179/179; browser ui-alignment, both tests.
- Proof: `test/postgres/excel-out.test.ts` (made-up "Kennel dogs": download by click, types read back with
  `file-table.mjs`, second company, read right revoked).

## Controls
`excel-out-money-currency`: run red and restored here.

## Red here and not from this packet
company-rule "customer B" (same on base), link-set-later (same on base), hygiene "matrix lock" (same on base);
two compiler time budgets and four dev-database-command tests (slow sandbox, no Docker; code not touched).
The whole unit folder was stopped by the one-hour limit; what ran to then was read, its reds are above or cured.

## Test it yourself
1. Open any list with "Export CSV (n)" and press **Excel** beside it. Open the file in Excel.
2. Select an amount: the format shows the currency and the status bar adds them up. A code like 0007 keeps its
   zeros; a date sorts as a date; a name typed as `=1+1` shows as typed, not 2. Sheet "About" says the filter.
3. A report: "Export Excel". The tax report: "Export Excel". Books for the auditor: "… as Excel" beside the yes.
4. A company-made list gets both links once it saves a view as a file in Customize (as for CSV).

## Not checked
Not opened in Excel, LibreOffice or Numbers: only read back with our own reader. No screenshot.

## Filed
- A lines list whose currency stands on the header has numbers without a currency, as its CSV has.
- A report's "Company" column holds the ID, as its CSV does; lists and tax name the company on "About".
- List and tax downloads write no receipt, as their CSV writes none.
- "Look again" after an unanswered press gives the CSV.
- A moment typed with a zone of its own shows in the company's zone.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "EXCEL-OUT-1",
  "base": "a36a68b1f6b02a817564793f701d07c33e6c2f4e",
  "head": "78c64d65e8c31ea3280e65f4a0343ff8d181c1fc",
  "changedPaths": [".github/workflows/ci.yml", "apps/web/src/component-registry.ts", "apps/web/src/engine-list.ts", "apps/web/src/field-value-format.ts", "apps/web/src/grouped-report.ts", "apps/web/src/list-declaration.ts", "apps/web/src/source-report.ts", "apps/web/src/step-button.ts", "apps/web/src/surface-runtime.ts", "apps/web/src/tax-report.ts", "package.json", "packages/postgres-provider/src/ledger-file-action.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/step-engines.ts", "packages/runtime/src/declared-report.ts", "packages/runtime/src/excel-file.ts", "packages/runtime/src/report-csv-cell.ts", "packages/runtime/src/source-report.ts", "packages/runtime/src/xlsx-writer.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/EXCEL-OUT-1.expected-red.json", "test/helpers/reachability-producers.ts", "test/integration/surface-data-binding.test.ts", "test/postgres/excel-out.test.ts", "test/postgres/ledger-file-button.test.ts", "test/postgres/report-days.test.ts", "test/unit/excel-file.test.ts", "test/unit/learn-tour.test.ts"],
  "symbols": [{"path": "packages/runtime/src/excel-file.ts", "name": "excelFile"}, {"path": "packages/runtime/src/excel-file.ts", "name": "figureCell"}, {"path": "apps/web/src/list-declaration.ts", "name": "declaredListTable"}, {"path": "packages/runtime/src/declared-report.ts", "name": "reportRows"}, {"path": "packages/runtime/src/source-report.ts", "name": "sourceReportRows"}, {"path": "apps/web/src/tax-report.ts", "name": "taxReportRows"}]
}
```
