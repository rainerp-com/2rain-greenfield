# AIM-0 — AI-import test fixtures and gold corpus: five businesses' messy files with the answers the eval scores against

Status: BUILT (review owed; full CI rides a train)
CI tier: full (pending)
Tests only, no product code · no Critical path · no migration, no rung · stops: none · base `origin/packet/TRAIN-3` `5ea65f0f`.
Design: `docs/design-notes/AI-IMPORT.md` §12 and design-read amendments 1-5 (on `origin/packet/AI-IMPORT-DESIGN`). Demo-only until sign-in closes (amendment 2): AIM-0 adds no screen or operation.

## Claims
1. `test/fixtures/ai-import/` holds 29 synthetic import files (16 CSV, 7 XLSX, 6 PDF: tables and one letter) for five businesses: distribution (Harbour Supply), fabrication, rental+repair, logistics, handyman.
2. Every file is built byte-exact from its business module (`build.ts`; `--check` fails on drift); `gold.json` per business carries each file's sha256.
3. Gold per table: target (released type, new type, line table, not data, AI-read table), purposes, header row, source key and row-identity stability, row counts, rows not imported with a reason, duplicate groups, money totals (file total, sum of rows, excluded, imported, which one reconciles), opening-stock quantity per item and location, column dispositions, money gross/open, date order with its evidence row, relations with their misses, secret canaries.
4. `test/unit/ai-import-corpus.test.ts` proves the gold against the bytes: headers, counts, skipped rows, duplicate groups (exhaustive), totals to the cent in exact decimals (no float), stock to the unit, relation misses, date order, choices and lifecycle states, canaries only in secret columns, field names real in `apps/web/release/app.authored.json`, and every required case present.
5. Amendment 5: a second company of the same tenant with its own C-001 (`harbour-east/`), another tenant's C-001, a keyless file and its re-sorted copy, the customer list re-exported with one added row (C-040), a stock file in non-base units.

## Coverage (43 cases in `REQUIRED_CASES`, each present at least once)
- Harbour Supply (CAD): BOM+CRLF customers with C-007/c-007, blank code, Gate code, password canary; items with leading zeros, Hazard class, an exact duplicate, a prose sheet carrying an injected instruction and an empty sheet; QuickBooks-layout Open Invoices (title rows, 3 groups, subtotals, grand total 4,182.40 open, `1,234.50` text, all-ambiguous MM/DD dates, unknown C-099 310.00, partly paid 150.00/120.00; imported 3,872.40); stock count (two locations, unknown SKU, negative qty); yard count in cases; 2-page price list PDF; cover letter PDF; walk-ins with no key.
- Fabrication (CAD): customers with a printed-report header on row 4, Excel serial dates, a TBD credit limit; plate stock with grade, heat number, an inch value in a mm column, on-hand and cost; open jobs (lifecycle, injected instruction, unknown and lower-case customer ids) with a Materials line sheet; mill certificate PDF.
- Rental+repair (USD): fleet with month-first dates; customers with a card column (test card number + canary) and `$5,000.00` limits; open contracts with a SUM formula total and an unknown asset; repair orders naming customer-owned equipment and one exported twice; rate sheet PDF.
- Logistics (CAD): bill-to terms typed five ways (value map onto Net 30); fleet workbook (Tractors, Trailers); loads with kg/lb mixed, one total that is not the sum of its parts, unknown account and tractor, a typed TOTAL 100.00 off the rows; semicolon/decimal-comma lane sheet; fuel card statement PDF.
- Handyman (CAD): keyless clients with a lockbox canary and an exact duplicate; DD/MM job log with clients typed by hand ("Mrs Okonkwo" misses), Y/N/part paid, SUM totals (owing 2,039.85; imported 1,909.85); receipts PDF.

## Decisions (one line each)
- Files are generated, not hand-saved: a deterministic stored-zip XLSX writer and an uncompressed PDF writer live under `test/fixtures/ai-import/` as test code; nothing in the product imports them, so FILL keeps its one parser (amendment 6).
- Row numbers in gold are physical and 1-based (CSV record, worksheet row, PDF table row); `importRows` assumes each duplicate group keeps one row.
- Ambiguous dates are labelled `ambiguous`, never resolved (amendment 7); a column is month- or day-first only when one of its own values proves it, and gold names that row.
- Reconciliation source per total (amendment 19): the file's own total row, "sum of rows, not independently checked", or "person resolves" when the file total disagrees.
- Secret-shaped columns (password, card, lockbox) are `skip` in gold and hold the canaries the AIM-2 red will look for.
- AI-read PDF tables are `reference` with zero import rows; their values are check-this (FILL A10).
- `.gitattributes` marks the corpus CSV `-text` and XLSX/PDF `binary` so BOM and CRLF survive `* text=auto eol=lf` (one-line bridge).
- Synthetic only: every company carries "(synthetic)" or an invented name, mail domains are `.example`, phones are 555-01xx; the test enforces both.
- Shard: the corpus test is a unit test (no PostgreSQL shard); about 0.3 s.

## Controls
None owed: tests-only packet, no silent-harm claim. Mutation check run once: gold Open Balance imported 3872.40 -> 3872.41 and C-099 dropped from misses turned the totals and relations tests red; restored with `git checkout --`.

## Gates
- typecheck, eslint, prettier (whole tree) green; `node scripts/regen-shared.mjs --check` green (test registered in `test:unit`, hygiene inventory, reachability producers).
- `test:unit` 1554/1554 green locally (first run had 21 reds from the shallow clone missing `git show` history; green after `git fetch --unshallow`).
- Readers outside the corpus accept the files: openpyxl reads every workbook (serial dates decode), pdftotext and pdf-lib read every PDF.
- Full CI not dispatched (packet instruction); it rides a train.

## Test it yourself
1. `node --import tsx --test test/unit/ai-import-corpus.test.ts` → 12 pass.
2. `node --import tsx test/fixtures/ai-import/build.ts --check` → silent, exit 0.
3. Open `test/fixtures/ai-import/harbour-supply/Open Invoices.xlsx` in a spreadsheet: totals 4,212.40 / 4,182.40; then `harbour-supply/gold.json`, table `open-invoices`: imported 3872.40, C-099 excluded.

## Filed
- `CI tier: full (pending)` is the packet instruction's wording; `check-record-ci-tier.mjs` canonical form is `CI tier: pending full` (report-only in build mode).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"AIM-0","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"1ec7dbba470df2cc3f5bbf79aeb4cd7dabd93728","changedPaths":[".gitattributes","package.json","test/architecture/repository-hygiene.test.ts","test/fixtures/ai-import/build.ts","test/fixtures/ai-import/fabrication.ts","test/fixtures/ai-import/fabrication/customers.xlsx","test/fixtures/ai-import/fabrication/gold.json","test/fixtures/ai-import/fabrication/mill-cert-H24.pdf","test/fixtures/ai-import/fabrication/open-jobs.xlsx","test/fixtures/ai-import/fabrication/plate-stock.csv","test/fixtures/ai-import/gold.ts","test/fixtures/ai-import/handyman.ts","test/fixtures/ai-import/handyman/clients.csv","test/fixtures/ai-import/handyman/gold.json","test/fixtures/ai-import/handyman/jobs-log.xlsx","test/fixtures/ai-import/handyman/materials-receipts.pdf","test/fixtures/ai-import/harbour-supply.ts","test/fixtures/ai-import/harbour-supply/Open Invoices.xlsx","test/fixtures/ai-import/harbour-supply/customers-2026-11-03.csv","test/fixtures/ai-import/harbour-supply/customers.csv","test/fixtures/ai-import/harbour-supply/gold.json","test/fixtures/ai-import/harbour-supply/harbour-east/customers.csv","test/fixtures/ai-import/harbour-supply/items.xlsx","test/fixtures/ai-import/harbour-supply/letter.pdf","test/fixtures/ai-import/harbour-supply/other-tenant/customers.csv","test/fixtures/ai-import/harbour-supply/price-list.pdf","test/fixtures/ai-import/harbour-supply/stock-count-2026-10-31.csv","test/fixtures/ai-import/harbour-supply/stock-yard-cases.csv","test/fixtures/ai-import/harbour-supply/walk-in-customers-resorted.csv","test/fixtures/ai-import/harbour-supply/walk-in-customers.csv","test/fixtures/ai-import/logistics.ts","test/fixtures/ai-import/logistics/customers-billto.csv","test/fixtures/ai-import/logistics/fleet.xlsx","test/fixtures/ai-import/logistics/fuel-card-statement.pdf","test/fixtures/ai-import/logistics/gold.json","test/fixtures/ai-import/logistics/lane-rates.csv","test/fixtures/ai-import/logistics/loads-october.csv","test/fixtures/ai-import/rental-repair.ts","test/fixtures/ai-import/rental-repair/customers.csv","test/fixtures/ai-import/rental-repair/equipment.csv","test/fixtures/ai-import/rental-repair/gold.json","test/fixtures/ai-import/rental-repair/open-contracts.xlsx","test/fixtures/ai-import/rental-repair/rate-sheet.pdf","test/fixtures/ai-import/rental-repair/repair-orders.csv","test/fixtures/ai-import/source.ts","test/fixtures/ai-import/writers.ts","test/helpers/reachability-producers.ts","test/unit/ai-import-corpus.test.ts"],"symbols":[{"path":"test/fixtures/ai-import/build.ts","name":"buildCorpus"},{"path":"test/fixtures/ai-import/writers.ts","name":"writeXlsx"},{"path":"test/fixtures/ai-import/writers.ts","name":"writePdf"},{"path":"test/fixtures/ai-import/gold.ts","name":"REQUIRED_CASES"},{"path":"test/fixtures/ai-import/source.ts","name":"buildBusiness"}]}
```
