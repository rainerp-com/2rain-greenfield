# AIM-1b — the AI-IMPORT code profiler: a parsed file table in, its columns, types, keys, relations and quality out

Status: BUILT (review owed; full CI rides a train)
CI tier: full (pending)

Pure function, no AI call, no database, no migration · Critical paths touched: none · stops: none · demo-only until sign-in closes (amendment 2; nothing here is wired to a screen or operation yet).
Base `origin/packet/TRAIN-3` `5ea65f0f`. Design: `docs/design-notes/AI-IMPORT.md` §3 and amendments 1, 6, 7, 8 of `docs/execution/reviews/AI-IMPORT-DESIGN-design-read.md` (both on `origin/packet/AI-IMPORT-DESIGN`).
**FileTable seam:** the parsed-table shape from FILL note §4 (`origin/packet/FILL-FROM-FILE-1-DESIGN`, `docs/design-notes/FILL-FROM-FILE.md:137-149`) is stated in exactly one file, `packages/runtime/src/import-profile/file-table.ts` (`FileTable`, `FileTableRow`, `FileTableCell`, `cellText`, `FILE_TABLE_LIMITS`). When FILL s2a lands, that file becomes a re-export of s2a's type (plus one adapter there if shapes differ); `profile.ts` and `exact-decimal.ts` name no cell kind of their own.

## Claims

1. Amounts are exact decimals (bigint digits + scale), never a JavaScript Number, never rounded; currencies never converted; a value with more decimals than its currency is a bad row and its total has no minor units (N4).
2. Report title rows, group headers, subtotal and grand-total rows are excluded from data only when a "Total" label AND the arithmetic agree; a "Total ..." name on a full data row stays data.
3. Every money column says `gross`, `open` or `unknown` (never guessed), and whether the file's own total row exists and agrees with its rows (amendment 7).
4. A date column readable day-first and month-first is `ambiguous`, never guessed (amendment 7).
5. A table with no source key (single column or, failing that, a strict pair) is flagged `noStableRowIdentity` (amendment 7: a re-sorted keyless file).
6. A secret-shaped column (name tokens per INTEGRATIONS I3, or credential-shaped values) keeps only `{index, name, secret: true}`: no samples, counts, totals, key or relation (amendment 8).
7. Same input, same output byte for byte; output is JSON-ready; the profiler refuses tables beyond FILL's 500 rows × 64 columns (`aiImport.tooManyRows`, amendment 6).

## Decisions (one line each)

- Location `packages/runtime/src/import-profile/` beside FILL's `file-read.ts` (runtime, no database); AIM-1a's intake calls `profileTables`.
- Minor-unit exponents reuse `CURRENCY_MINOR_UNITS_V0` (canonical-model); an unlisted currency (EUR) sums exactly with `minorUnits: null`.
- I3 secret classifier implemented once here on whole name tokens (the note's bare regex would flag "Business" as `sin`); INT-3 adopts or replaces this one function.
- Vendor layout recognisers (QBO/Xero/Sage) are not shipped: the generic label+arithmetic rule covers the QBO open-invoice layout; signatures arrive later as data (amendment 1).
- Candidate key ranking: header names a key (code, id, sku, num, ref…) first, then leftmost; an integer column is a key only when its name says so.
- Relation threshold: ≥95% of distinct values contained, or a single miss with ≥2 contained (small files); misses always listed (first 20).
- A number style readable both ways (`1,234` only) is text + `numberStyleAmbiguous`, per FILL §4 "one style per column".
- Fixtures are local and small (`test/unit/import-profile.test.ts`): `packet/AIM-0` had not been pushed. Adopt AIM-0's corpus when it lands.
- The Stripe-shaped example token first used in a test tripped push protection; replaced by a neutral credential shape before the first push of that commit.

## Slices

- s1 profiler + tests + controls — Test it yourself below.

## Controls (`test/evidence/AIM-1b.expected-red.json`, 7/7 reproduced locally at `4ea2d8cb`)

- `aim1b-amount-read-as-number` → claim 1 (sum off by one minor unit).
- `aim1b-total-label-guard-removed` → claim 2 (subtotal and total rows become invoices).
- `aim1b-own-total-agreement` → claim 3 (an incomplete file's total reads as agreeing).
- `aim1b-open-read-as-gross` → claim 3 (open balance reported gross).
- `aim1b-date-order-guessed` → claim 4.
- `aim1b-keyless-row-identity` → claim 5.
- `aim1b-secret-column-kept` → claim 6 (password samples appear).

## Gates (local, at `4ea2d8cb`)

- `pnpm typecheck`, `pnpm lint`, `pnpm format`: green. `node scripts/regen-shared.mjs --check`: current.
- `pnpm test:unit`: 1454/1475 in the first run; the 21 reds were all `git show <sha>` on two commits absent from this shallow clone (environment). After fetching them the 10 affected files pass 208/208; `import-profile.test.ts` 17/17.
- `rental-customize-discovery`: 52/52; slowest test 41 s; sandbox `wallClockLimitMilliseconds: 90_000` (`packages/customization/src/sandbox.ts:25`) unchanged.
- `scripts/check-records.sh`: exit 0; one build-mode warning that line 4 should read `CI tier: pending full` (kept as the packet instruction orders).
- `expected-red.mjs validate`: 151 manifests live. Full CI: not run (rides a train). PostgreSQL shard: none (no PostgreSQL test file; amendment 3).

## Test it yourself

`node --import tsx --test test/unit/import-profile.test.ts` → 17 pass.
`node test/helpers/expected-red.mjs run --manifest test/evidence/AIM-1b.expected-red.json` → `OK (7 expected red(s) reproduced and restored)`.

## Filed

- AIM-1a: wire `profileTables` into intake; store the profile per file; cross-file relations need every table of a project in one call.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1", "packet": "AIM-1b",
  "base": "5ea65f0fd7e49eeb23b5e5fc263450df9d069964", "head": "4ea2d8cb4efa1854dfe7eb2ea53080bd3e05a03e",
  "changedPaths": [
    "package.json", "packages/runtime/src/import-profile/exact-decimal.ts", "packages/runtime/src/import-profile/file-table.ts", "packages/runtime/src/import-profile/profile.ts",
    "test/architecture/repository-hygiene.test.ts", "test/evidence/AIM-1b.expected-red.json", "test/helpers/reachability-producers.ts", "test/unit/import-profile.test.ts"
  ],
  "symbols": [{"path": "packages/runtime/src/import-profile/profile.ts", "name": "profileTables"}, {"path": "packages/runtime/src/import-profile/file-table.ts", "name": "FileTable"}, {"path": "packages/runtime/src/import-profile/exact-decimal.ts", "name": "parseAmount"}, {"path": "packages/runtime/src/import-profile/profile.ts", "name": "isSecretShapedName"}]
}
```
