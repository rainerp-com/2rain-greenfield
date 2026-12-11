# BC-0 BILL-CLAIM-ENGINE — a bill stock line splits into clearing relief and price variance, to the cent

Status: AMENDED (fix round done; full CI rides a train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48844789712

Branch `packet/BC-0` from `origin/packet/TRAIN-3` `5ea65f0fd`. Pure engine, oracle, ADR text. No posting, no
migration, no SQL, no Critical path (§4 pathspecs). Charter: BILL-CLAIM design read amendments 7-9, orchestrator
ruling 2026-12-11; INV-VALUATION owner addendum (D5 approved). Fix round: BC-0-review findings 1-6 per its ruling.
**Merge order (finding 4): packet/BILL-CLAIM-DESIGN lands on the same train before BC-0** (the ADR cites its note).

## Claims
1. `clearingRelief` = roundHalfUp(Rm × q / Rq): exact rational on BigInt, one rounding; a fully billed receipt
   relieves exactly A (I1), never a rounded unit cost × q (example B 3,333/3,334/3,333).
2. Rounding is half up (`roundHalfUpRatio`), within ½ minor unit of the exact share.
3. Corrected I2 (amendment 8): Rq = 0 ⇒ Rm = 0, one direction. Rm = 0 with Rq > 0 relieves 0; the line goes wholly
   to variance (10 kg at 5.00: 9.99 kg relieves 5.00, the last 0.01 kg relieves 0.00).
4. A line for more than the open quantity, zero or malformed quantity, negative or non-bigint money (line base,
   tax, Rm, A, stored settlement) and settled money above A refuse by name; a live zero-unit settlement carrying
   money refuses `billClaim.entitlementInconsistent` (finding 3).
5. I3: b = base + frozen non-recoverable tax = c + price variance + tax variance, exactly; v may be a credit.
6. `remainingOf` sums only live stored settlements: a void restores exactly the stored figures (example D).
7. Examples A-D of the design note reproduce to the cent (A: GRNI 0.00, variance 6.35).
8. ADR-0093 §3 2026-12-11 amendment (owner D5): keeps "exact base plus frozen non-recoverable tax" as the
   entitlement bound; only base − relief is ruled to price variance; non-recoverable tax treatment is a declared
   setting (read am. 28), **accountant pending** (finding 1, ruling); §3 Canadian starter points to it.

## Decisions
- One divide (finding 5): `roundHalfUpRatio` delegates to line-totals `exactQuotient` (scale 0); no new copy.
- New files only: not exported from `canonical-model/src/index.ts` (avoids name collisions); callers import the path.
- Property test: 10,000 seeded sequences; reaches voids, zero relief, scale 18. Quantities exact text; no float.
- ADR role ID `purchase_price_variance` stays behind door 2 (LEDGER-STARTER-3 ratification gate); text says so.
- Line ordering of several lines on one movement (am. 15) is BC-1b's; not built here.

## Slices
Engine `216f15249`; manifest `359640380`; ADR `9c8dbc872`; fix round `164495abd`, `f9ca4dfa3` (Test it yourself).

## Controls (test/evidence/BC-0.expected-red.json; all 11 reproduced and restored locally)
- `bc0-share-of-remaining` (rounded unit cost × q) -> claim 1 (3 kills)
- `bc0-round-half-up` (floor, in line-totals `exactQuotient`) -> claim 2 (5 kills)
- `bc0-i2-one-direction` (two-direction rule: unbillable remainder) -> claim 3 (2 kills)
- claim 4, widened (finding 6), 1 kill each: `bc0-quantity-bound`, `bc0-settled-money-sign` (silent over-relief),
  `bc0-line-base-sign`, `bc0-open-amount-sign`, `bc0-settled-above-amount`, `bc0-zero-quantity-settlement`
- `bc0-line-cost-tax` (PST dropped from line cost) -> claim 5 (4 kills)
- `bc0-void-restores-stored` (voided settlements still counted) -> claim 6 (3 kills)

## Gates
- Fix round: typecheck, eslint ., prettier --check .: green. `node scripts/regen-shared.mjs`: nothing to regenerate.
- test:unit: 1471 tests; 4 files red only from the shallow clone (`git show` of absent commits), re-run green (88/88)
  after fetching them. clearing-relief 13/13. expected-red validate + run: 11/11. Full CI: pending (rides a train).

## Test it yourself
1. `node --import tsx --test test/unit/clearing-relief.test.ts` -> 13 pass.
2. `node test/helpers/expected-red.mjs run --manifest test/evidence/BC-0.expected-red.json` -> 11 reds reproduced.

## Filed
- P2P-1 `roundRatio` and IV P1 `allocate.ts` to call line-totals `exactQuotient` (or `roundHalfUpRatio`) (am. 7).

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "BC-0",
  "base": "5ea65f0fd7e49eeb23b5e5fc263450df9d069964",
  "head": "f9ca4dfa3bb9b052eb346b98d59b6386f548bc93",
  "changedPaths": [
    "docs/decisions/ADR-0093-ledger-and-posting-rules.md",
    "package.json",
    "packages/canonical-model/src/clearing-relief.ts",
    "test/architecture/repository-hygiene.test.ts",
    "test/evidence/BC-0.expected-red.json",
    "test/helpers/reachability-producers.ts",
    "test/unit/clearing-relief.test.ts"
  ],
  "symbols": [
    { "path": "packages/canonical-model/src/clearing-relief.ts", "name": "clearingRelief" },
    { "path": "packages/canonical-model/src/clearing-relief.ts", "name": "remainingOf" },
    { "path": "packages/canonical-model/src/clearing-relief.ts", "name": "splitBillLine" },
    { "path": "packages/canonical-model/src/clearing-relief.ts", "name": "roundHalfUpRatio" }
  ]
}
```
