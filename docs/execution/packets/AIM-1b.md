# AIM-1b — the AI-IMPORT code profiler: a parsed file table in, its columns, types, keys, relations and quality out

Status: AMENDED (fix round done; full CI rides a train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48889496391

Pure function, no AI call, no database, no migration · Critical paths touched: none · stops: none · demo-only until sign-in closes (amendment 2; nothing here is wired to a screen or operation yet).
Base `origin/packet/TRAIN-3` `5ea65f0f`; `origin/packet/AIM-0` `b42918d4` merged in (fix round, no rebase); then `origin/main` and AIM-0's tip `1920f902` merged (train-drop fix).
**Train-drop fix (TRAIN-5):** re-scored on AIM-0's tip, whose fix round marks rental-repair `DL #` secret; the I3 classifier now takes a whole `dl` token and `driver(s)licen…` as secret (fail-safe), so the corpus test is green again with no gold contradicted (129/169 column types as gold); control `aim1b-dl-licence-secret` added. Design: `docs/design-notes/AI-IMPORT.md` §3 and amendments 1, 6, 7, 8 of `docs/execution/reviews/AI-IMPORT-DESIGN-design-read.md`. Review: `docs/execution/reviews/AIM-1b-review.md` (FIX; all sixteen findings adopted).
**FileTable seam:** the parsed-table shape from FILL note §4 is stated in exactly one file, `packages/runtime/src/import-profile/file-table.ts`. When FILL s2a lands, that file becomes a re-export of s2a's type (plus one adapter if shapes differ).

## Claims (guiding rule: when unsure, flag and ask; never silently guess money, currency, totals, keys or headers)

1. Amounts are exact decimals (bigint digits + scale), never a JavaScript Number, never rounded; currencies never converted; only an ISO 4217 code or symbol marks a currency (INV1001, 5 PCS are not money); a filled currency cell that is not an ISO code, or contradicts the amount's own code, is a bad row kept out of every total; a value with more decimals than its currency is a bad row with `minorUnits: null`; a stored exponent beyond ±400 is not a number.
2. A row is excluded as a subtotal/grand total only when its first cell carries a total label (Total, Totals, Subtotal, Sub-total, Grand Total, Sum) AND its numbers are the sum above; a full row with text beyond its label stays data; a full numbers-only row whose numbers disagree stays data marked `possibleTotalRow`; any data row whose every number is the sum of the rows above is flagged `possibleTotalRow`. A one-cell row is a group header only where it heads a group.
3. Every money column says `gross`, `open` or `unknown`: a qualifier (paid, tax, discount, credit, net, fee, rate, quantity…) gives unknown; bare Amount/Total is gross only beside an open column, bare Balance open only beside a gross one. The own total is compared per currency (`agrees: null` + `mixedCurrencyTotal` when it names none across several).
4. A date column readable day-first and month-first is `ambiguous`, never guessed.
5. Row identity is stable only for a strict key (no blank, no folded duplicate) with a key-named column; otherwise `noSourceKey`, `keyNotUnique` or `keyNotNamed`, flagged `noStableRowIdentity`.
6. A secret column (name per I3 by substring, short words as whole tokens; or most values credential-shaped) keeps only `{index, name, secret: true}`; one credential-shaped value flags `secretShapedValues` and is never published; a credential-shaped header cell is never a name. UUIDs and EAN-13 barcodes are not secrets.
7. A detected header is the header-shaped row as wide as the data below; a skipped candidate or a data-shaped header is flagged `headerUncertain`.
8. Same input, same output; JSON-ready; refuses >500 rows (`aiImport.tooManyRows`) and >64 columns (`aiImport.tooManyColumns`).

## Decisions (one line each)

- Location `packages/runtime/src/import-profile/` (runtime, no database); AIM-1a's intake calls `profileTables`. (The earlier "beside FILL's file-read.ts" was wrong: no such file exists.)
- I3 classifier widened to substring stems plus `lockbox`/`passcode`/`cardnumber`; a header named "Secretary…" is flagged secret (fail-safe).
- Empty currency cell beside a currency column: company currency, flagged `currencyDefaulted` (stated rule).
- A unique free-text column (Description, Name) is a candidate key, never the row identity (`keyNotNamed`).
- Corpus: `test/fixtures/ai-import/file-tables.ts` turns AIM-0's row data into FileTables (no parser; PDFs are AI-read, not profiled); the local fixtures remain as one rule each.
- Corpus divergences left as flagged/safe: 129/169 column types as gold (130/170 before AIM-0's tip) (choiceLike vs text, unnamed money columns typed decimal); `stock-yard-cases` key SKU ⊂ gold SKU+Location (unique in 3 rows).
- Vendor layout recognisers not shipped; relation threshold ≥95% or a single miss with ≥2 contained; number style readable both ways is text + `numberStyleAmbiguous`.

## Controls (`test/evidence/AIM-1b.expected-red.json`, 35/35 red for their stated reason after the train-drop fix)

- Original seven (four re-pointed at the fixed code): amount-read-as-number, total-label-guard-removed, own-total-agreement, open-read-as-gross, date-order-guessed, keyless-row-identity, secret-column-kept.
- Findings: f1 ×3 (label, text cells, arithmetic flag), f2, f3, f4 ×3 (qualifier, bare total, quantity), f5, f6 ×2, f7, f8 ×4 (majority, sample, EAN, UUID), f9, f10, f11, f12 ×4 (amount scale, full-row total, value secret, row limit), f13 ×2, f14, f15; dl-licence-secret (kill: `rental-repair/customers: DL # not secret`).

## Gates (local, at `080c580d`)

- Train-drop fix: typecheck, eslint, prettier green; `regen-shared` nothing to regenerate; `test:unit` 1594/1594; `expected-red.mjs run` OK (35); no migration, no PostgreSQL file, schema snapshots untouched.

- `pnpm typecheck`, `pnpm lint`, `pnpm format`: green. `node scripts/regen-shared.mjs`: nothing to regenerate; `--check` current.
- `pnpm test:unit`: 1591 tests, 1590 pass, 1 fail — `record-import-task` "import controls each identify one live production target" refused a dirty tree (this record was being edited mid-run; EXPECTED_RED_TREE_NOT_FROZEN); re-run on the committed tree: green. `import-profile.test.ts` 37/37 (incl. the AIM-0 corpus test).
- `expected-red.mjs run --manifest test/evidence/AIM-1b.expected-red.json`: OK (34).
- Full CI: not run (rides a train). PostgreSQL shard: none.

## Test it yourself

`node --import tsx --test test/unit/import-profile.test.ts` → 37 pass (the corpus test prints its column-type score).
`node test/helpers/expected-red.mjs run --manifest test/evidence/AIM-1b.expected-red.json` → `OK (35 expected red(s) reproduced and restored)`.

## Filed

- changedPaths below include the merged `packet/AIM-0` corpus (its own record: `AIM-0.md`).
- AIM-1a: wire `profileTables` into intake; cross-file relations need every table of a project in one call.
- INT-3: adopt or replace `isSecretShapedName`/`isSecretShapedValue` (finding 8 shapes noted there too).

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1", "packet": "AIM-1b",
  "base": "5ea65f0fd7e49eeb23b5e5fc263450df9d069964", "head": "080c580d256eb24989de664bc6cc58b987f6777e",
  "changedPaths": [
    "package.json", "packages/runtime/src/import-profile/exact-decimal.ts", "packages/runtime/src/import-profile/file-table.ts", "packages/runtime/src/import-profile/profile.ts",
    "test/architecture/repository-hygiene.test.ts", "test/evidence/AIM-1b.expected-red.json", "test/fixtures/ai-import/file-tables.ts", "test/helpers/reachability-producers.ts", "test/unit/import-profile.test.ts",
    ".gitattributes", "test/fixtures/ai-import/build.ts", "test/fixtures/ai-import/fabrication.ts", "test/fixtures/ai-import/fabrication/customers.xlsx",
    "test/fixtures/ai-import/fabrication/gold.json", "test/fixtures/ai-import/fabrication/mill-cert-H24.pdf", "test/fixtures/ai-import/fabrication/open-jobs.xlsx", "test/fixtures/ai-import/fabrication/plate-stock.csv",
    "test/fixtures/ai-import/gold.ts", "test/fixtures/ai-import/handyman.ts", "test/fixtures/ai-import/handyman/clients.csv", "test/fixtures/ai-import/handyman/gold.json",
    "test/fixtures/ai-import/handyman/jobs-log.xlsx", "test/fixtures/ai-import/handyman/materials-receipts.pdf", "test/fixtures/ai-import/harbour-supply.ts", "test/fixtures/ai-import/harbour-supply/Open Invoices.xlsx",
    "test/fixtures/ai-import/harbour-supply/customers-2026-11-03.csv", "test/fixtures/ai-import/harbour-supply/customers.csv", "test/fixtures/ai-import/harbour-supply/gold.json", "test/fixtures/ai-import/harbour-supply/harbour-east/customers.csv",
    "test/fixtures/ai-import/harbour-supply/items.xlsx", "test/fixtures/ai-import/harbour-supply/letter.pdf", "test/fixtures/ai-import/harbour-supply/other-tenant/customers.csv", "test/fixtures/ai-import/harbour-supply/price-list.pdf",
    "test/fixtures/ai-import/harbour-supply/stock-count-2026-10-31.csv", "test/fixtures/ai-import/harbour-supply/stock-yard-cases.csv", "test/fixtures/ai-import/harbour-supply/walk-in-customers-resorted.csv", "test/fixtures/ai-import/harbour-supply/walk-in-customers.csv",
    "test/fixtures/ai-import/logistics.ts", "test/fixtures/ai-import/logistics/customers-billto.csv", "test/fixtures/ai-import/logistics/fleet.xlsx", "test/fixtures/ai-import/logistics/fuel-card-statement.pdf",
    "test/fixtures/ai-import/logistics/gold.json", "test/fixtures/ai-import/logistics/lane-rates.csv", "test/fixtures/ai-import/logistics/loads-october.csv", "test/fixtures/ai-import/rental-repair.ts",
    "test/fixtures/ai-import/rental-repair/customers.csv", "test/fixtures/ai-import/rental-repair/equipment.csv", "test/fixtures/ai-import/rental-repair/gold.json", "test/fixtures/ai-import/rental-repair/open-contracts.xlsx",
    "test/fixtures/ai-import/rental-repair/rate-sheet.pdf", "test/fixtures/ai-import/rental-repair/repair-orders.csv", "test/fixtures/ai-import/source.ts", "test/fixtures/ai-import/writers.ts",
    "test/unit/ai-import-corpus.test.ts"
  ],
  "symbols": [{"path": "packages/runtime/src/import-profile/profile.ts", "name": "profileTables"}, {"path": "packages/runtime/src/import-profile/file-table.ts", "name": "FileTable"}, {"path": "packages/runtime/src/import-profile/exact-decimal.ts", "name": "parseAmount"}, {"path": "packages/runtime/src/import-profile/profile.ts", "name": "isSecretShapedName"}]
}
```
