# CCA-1 — Canadian capital cost allowance tracked apart from book depreciation (pure part, wave 1)

Status: AMENDED (fix round done; full CI rides a train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48755472356
Branch `packet/CCA-1` from `origin/packet/TRAIN-3` `5ea65f0f`. No migration, writer call, ledger row or Critical path. Stops: none.
Design, on `origin/packet/REVREC-ASSETS-DESIGN`: `docs/design-notes/REVREC-ASSETS.md` §6, §12 row 8 (`6e750e0b3`); charter =
`docs/execution/reviews/REVREC-ASSETS-DESIGN-design-read.md` (`44137f83f`) amendment 20 l.102-104, ruling Q7 l.160, wave 1 l.163.

## Claims
1. `ccaPoolYear` computes one class-year: opening UCC + additions − deducted proceeds; recapture when negative; terminal loss when no
   property remains and the balance is positive; otherwise maximum = floor(base × rate × short-year fraction) in CAD cents.
2. A disposal deducts min(capital cost, proceeds); the excess is reported as a capital-gain memo, never recapture (oracle D variant).
3. The first-year factor is read per addition from its available-for-use day and applies to net additions; deducted proceeds
   reduce the lowest-factor group first. Ineligible additions take the row's `ineligibleFactor`. The maximum is capped at the
   undepreciated amount, whatever the row's rate and factor, so closing UCC is never negative.
4. A short tax year (< 365 days) prorates the maximum by days/365; a year over 371 days or under 1 is refused.
5. The claim is optional: absent claims the maximum (`claimSource: 'maximum'`); a person's claim 0..maximum is kept; above the
   maximum is refused by name; a claim above 0 in a recapture or terminal-loss year is refused (a claim of 0 is kept).
6. Own-rule classes (10.1, 54, 55, 13, 14, 14.1, 12, 29, 53, 43.1, 43.2) are refused before any row lookup; unknown class, non-CAD,
   negative amount, bad day (`cca.dayInvalid`), day outside the year, schedule gap or class change too. One test per refusal.
7. Rates, classes, factors and date ranges are data in `cca-catalog.ts` (`CCA_CATALOG_VERSION` 1, pinned row by row), every row
   `confirmation: 'accountantToConfirm'`; the arithmetic names no class. `ccaPoolSchedule` chains closing UCC to next opening.
8. Oracle D: 50,000.00 class 10, 30%, factor 0.5 → 7,500.00; 12,750.00; sold 35,000.00 → recapture 5,250.00, UCC 0. Billing's
   `Fraction` agrees on 400 generated class-years and the pool identity holds.

## Rows the accountant must confirm (none is stated as law; pinned by the catalog test)
- Class rates: 1 4%, 3 5%, 6 10%, 8 20%, 10 30%, 16 40%, 17 8%, 38 30%, 43 30%, 44 25%, 46 30%, 50 55%.
- First-year factors by available-for-use day (all pooled classes): before 2018-11-21 0.5; 2018-11-21..2023-12-31 1.5;
  2024-01-01..2027-12-31 1.0; from 2028-01-01 0.5; ineligible property 0.5 throughout.
- Short year days/365; longest year 371 days; proceeds reduce the lowest factor first; maximum floored to the cent and capped at
  undepreciated. The refused-class list and each rule text (claim 6); whether 12 or 53 should instead be modelled.

## Decisions
- Catalog as versioned data rows in code (Q7 "data rows"), not the note's `tax_cca_classes` table: no storage in the pure part.
- Only CAD (design Q7), no conversion. Special classes refused, not modelled; each becomes a row when a packet models its rule.
- Filed: the register step (additions/disposals per class-year from the register, CCA schedule read) waits for ASSET-REGISTER-1.

## Controls (`test/evidence/CCA-1.expected-red.json`, 9/9 run and red with `test/helpers/expected-red.mjs run`)
- `cca-lesser-of-cost-and-proceeds` → claim 2 (design C12): recapture 30,250.00 instead of 20,250.00.
- `cca-net-additions` → claim 3 (2020, factor 1.5): maximum 10,800.00 instead of 11,400.00.
- `cca-proceeds-lowest-factor-first` → claim 3 (same fixture): maximum 10,200.00 instead of 11,400.00.
- `cca-maximum-capped` → claim 3: maximum 15,000.00 on 10,000.00 left (rate 1, factor 1.5) instead of 10,000.00.
- `cca-amount-nonnegative` → claim 6: an addition of −5,000.00 computes instead of `cca.amountInvalid`.
- `cca-short-year-proration` → claim 4: maximum 20,000.00 instead of 9,917.80. `cca-claim-capped` → claim 5: above max accepted.
- `cca-terminal-loss` → claim 1: the pool continues instead of a 7,000.00 terminal loss.
- `cca-own-rule-classes-refused` → claim 6: given pool rows for the refused classes, 10.1 computes instead of being refused.

## Gates (local, at head; fix round 2026-12-11)
typecheck, eslint, prettier green; `test:unit` 1563/1563 (two old commits fetched into the shallow clone); regen-shared current;
expected-red 9/9. No PostgreSQL file. Full CI rides a train: no PR run URL yet, so not queue-eligible until one is added (AGENTS §5).

## Test it yourself
1. `node --import tsx --test test/unit/cca-pool.test.ts` → 21 pass, including oracle D.
2. `node test/helpers/expected-red.mjs run --manifest test/evidence/CCA-1.expected-red.json` → 9 killed, all restored.
3. In `cca-catalog.ts` change class 10's rate to `'0.25'`: oracle D goes red (6,250.00, not 7,500.00).

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "CCA-1",
  "base": "5ea65f0fd7e49eeb23b5e5fc263450df9d069964",
  "head": "e675ea0f9931daed8c935d07adcdd6712761f921",
  "changedPaths": [
    "package.json",
    "packages/domain/src/bookkeeping/cca-catalog.ts",
    "packages/domain/src/bookkeeping/cca.ts",
    "test/architecture/repository-hygiene.test.ts",
    "test/evidence/CCA-1.expected-red.json",
    "test/helpers/reachability-producers.ts",
    "test/unit/cca-pool.test.ts"
  ],
  "symbols": [
    { "path": "packages/domain/src/bookkeeping/cca.ts", "name": "ccaPoolYear" },
    { "path": "packages/domain/src/bookkeeping/cca.ts", "name": "ccaPoolSchedule" },
    { "path": "packages/domain/src/bookkeeping/cca.ts", "name": "CcaRefusal" },
    { "path": "packages/domain/src/bookkeeping/cca-catalog.ts", "name": "CCA_CLASS_ROWS" },
    { "path": "packages/domain/src/bookkeeping/cca-catalog.ts", "name": "CCA_REFUSED_CLASSES" }
  ]
}
```
