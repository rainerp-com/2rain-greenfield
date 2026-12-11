# CCA-1 — Canadian capital cost allowance tracked apart from book depreciation (pure part, wave 1)

Status: BUILT (review owed; full CI rides a train)
CI tier: full (pending)
Branch `packet/CCA-1` from `origin/packet/TRAIN-3` `5ea65f0f`. Design: REVREC-ASSETS §6 + design read amendment 20 + orchestrator
ruling 2026-12-11 (Q7). No migration, no writer call, no ledger row, no Critical path. Stops: none. Register step waits for ASSET-REGISTER-1.

## Claims
1. `ccaPoolYear` computes one class-year: opening UCC + additions − deducted proceeds; recapture when negative; terminal loss when no
   property remains and the balance is positive; otherwise maximum = floor(base × rate × short-year fraction) in CAD cents.
2. A disposal deducts min(capital cost, proceeds); the excess is reported as a capital-gain memo, never recapture (oracle D variant).
3. The first-year factor is read per addition from its available-for-use day and applies to net additions; deducted proceeds
   reduce the lowest-factor group first. Ineligible additions take the row's `ineligibleFactor`.
4. A short tax year (< 365 days) prorates the maximum by days/365; a year over 371 days or under 1 is refused.
5. The claim is optional: absent claims the maximum (`claimSource: 'maximum'`); a person's claim 0..maximum is kept; above the
   maximum is refused by name; any claim in a recapture or terminal-loss year is refused.
6. Classes with their own rules are refused by name (`cca.classRuleNotModelled`, the rule in the message): 10.1, 54, 55, 13, 14,
   14.1, 12, 29, 53, 43.1, 43.2. Unknown class, non-CAD, a day outside the tax year are refused by name.
7. Rates, classes, factors and date ranges are data in `cca-catalog.ts` (catalog version 1, append-only), every row
   `confirmation: 'accountantToConfirm'`; the arithmetic names no class. `ccaPoolSchedule` chains closing UCC to next opening.
8. Oracle D pinned: 50,000.00 class 10 at 30%, factor 0.5 → 7,500.00 / 42,500.00; 12,750.00 / 29,750.00; sold 35,000.00 →
   recapture 5,250.00, UCC 0. An independent oracle (billing's `Fraction`) agrees on 400 generated class-years and the pool identity holds.

## Rows the accountant must confirm (none is stated as law)
- Class rates: 1 4%, 3 5%, 6 10%, 8 20%, 10 30%, 16 40%, 17 8%, 38 30%, 43 30%, 44 25%, 46 30%, 50 55%.
- First-year factors by available-for-use day (all pooled classes): before 2018-11-21 0.5; 2018-11-21..2023-12-31 1.5;
  2024-01-01..2027-12-31 1.0; from 2028-01-01 0.5; ineligible property 0.5 throughout.
- Short year: days / 365, applied to every listed class; longest tax year 371 days.
- Proceeds reduce the lowest-factor additions first; the maximum is floored to the cent; an absent claim takes the maximum.
- The refused-class list and each rule text (claim 6); whether 12 or 53 should instead be modelled.

## Decisions
- Catalog kept as versioned data in code, not a migration (packet allowance); a table arrives with the register step if needed.
- Only CAD (design Q7). No currency conversion.
- Refuse rather than model the special classes; each becomes a catalog row when a packet models its rule.
- Filed: the register step (asset class → additions/disposals per class-year, CCA schedule read) waits for ASSET-REGISTER-1.

## Controls (`test/evidence/CCA-1.expected-red.json`, 7/7 reproduced with `test/helpers/expected-red.mjs run`)
- `cca-lesser-of-cost-and-proceeds` → claim 2 (design C12): recapture 30,250.00 instead of 20,250.00.
- `cca-net-additions` → claim 3: maximum 9,300.00 instead of 9,900.00.
- `cca-proceeds-lowest-factor-first` → claim 3: adjustment −5,000.00 instead of −3,000.00.
- `cca-short-year-proration` → claim 4: maximum 20,000.00 instead of 9,917.80.
- `cca-claim-capped` → claim 5: a claim above the maximum is accepted.
- `cca-terminal-loss` → claim 1: the pool continues instead of a 7,000.00 terminal loss.
- `cca-own-rule-classes-refused` → claim 6: class 10.1 falls through to "unknown" instead of its named rule.

## Gates (local, at head)
typecheck, eslint, prettier green; `test:unit` 1552/1552 (after fetching two historical commits the shallow clone lacked);
`regen-shared --check` current; expected-red 7/7. No PostgreSQL file. Full CI rides a train. Pre-existing, unrelated:
`repository-hygiene` "matrix lock and legacy-process waits" needs Docker, red on TRAIN-3 too.

## Test it yourself
1. `node --import tsx --test test/unit/cca-pool.test.ts` → 10 pass, including oracle D.
2. `node test/helpers/expected-red.mjs run --manifest test/evidence/CCA-1.expected-red.json` → 7 killed, all restored.
3. In `cca-catalog.ts` change class 10's rate to `'0.25'`: oracle D goes red (6,250.00, not 7,500.00).

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "CCA-1",
  "base": "5ea65f0fd7e49eeb23b5e5fc263450df9d069964",
  "head": "94b41aeb054ab2c7b8ea743961e6b9394d1b51db",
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
