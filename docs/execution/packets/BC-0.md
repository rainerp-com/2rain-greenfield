# BC-0 BILL-CLAIM-ENGINE — a bill stock line splits into clearing relief and price variance, to the cent

Status: BUILT (Critical review owed; full CI rides a train)
CI tier: full (pending)

Branch `packet/BC-0` from `origin/packet/TRAIN-3` `5ea65f0fd`. Pure engine, oracle, ADR text. No posting, no
migration, no SQL, no Critical path (§4 pathspecs). Charter: BILL-CLAIM design read amendments 7-9, orchestrator
ruling 2026-12-11; INV-VALUATION owner addendum (D5 approved). No stops.

## Claims
1. `clearingRelief` = roundHalfUp(Rm × q / Rq): exact rational on BigInt, one rounding; a fully billed receipt
   relieves exactly A (I1), never a rounded unit cost × q (example B 3,333/3,334/3,333).
2. Rounding is half up (`roundHalfUpRatio`), within ½ minor unit of the exact share.
3. Corrected I2 (amendment 8): Rq = 0 ⇒ Rm = 0, one direction. Rm = 0 with Rq > 0 relieves 0; the line goes wholly
   to variance (10 kg at 5.00: 9.99 kg relieves 5.00, the last 0.01 kg relieves 0.00).
4. A line for more than the open quantity, zero or malformed quantity, negative or non-bigint money refuse by name.
5. I3: b = base + frozen non-recoverable tax = c + price variance + tax variance, exactly; v may be a credit.
6. `remainingOf` sums only live stored settlements: a void restores exactly the stored figures (example D).
7. Examples A-D of the design note reproduce to the cent (A: GRNI 0.00, variance 6.35).
8. ADR-0093 §3 carries the dated 2026-12-11 amendment (owner D5), the note's recommended wording.

## Decisions
- P2P-1 `match-variance.ts` and IV P1 `allocate.ts` are unmerged (one trunk, no stacking): BC-0 owns
  `roundHalfUpRatio`; half up on non-negatives = their half away from zero; whichever lands later imports it (am. 7).
- "Last takes the rest" is not a separate branch: at q = Rq the exact share is Rm, so one formula; tested directly.
- New files only: not exported from `canonical-model/src/index.ts` (avoids name collisions); callers import the path.
- Quantities: exact decimal text, any scale (18 tested); money: bigint minor units; no float anywhere.
- Property test: 10,000 seeded sequences (~0.4 s), corpus asserts it reaches voids, zero relief, scale 18, 1-3 unit A.
- ADR role ID `purchase_price_variance` stays behind door 2 (LEDGER-STARTER-3 ratification gate); text says so.
- Line ordering of several lines on one movement (am. 15) is BC-1b's; not built here.

## Slices
1. Engine + oracle + property test (`216f15249`) — Test it yourself §1.
2. Expected-red manifest (`359640380`); 3. ADR-0093 amendment (`9c8dbc872`).

## Controls (test/evidence/BC-0.expected-red.json; all 6 reproduced and restored locally)
- `bc0-share-of-remaining` (rounded unit cost × q) -> claim 1 (3 kills)
- `bc0-round-half-up` (floor) -> claim 2 (5 kills)
- `bc0-i2-one-direction` (two-direction rule: unbillable remainder) -> claim 3 (2 kills)
- `bc0-quantity-bound` (over-quantity accepted) -> claim 4 (1 kill)
- `bc0-line-cost-tax` (PST dropped from line cost) -> claim 5 (4 kills)
- `bc0-void-restores-stored` (voided settlements still counted) -> claim 6 (2 kills)

## Gates
- typecheck, eslint ., prettier --check .: green. `node scripts/regen-shared.mjs`: registered; `--check` current.
- test:unit: 1470 tests; 14 red only from the shallow clone (`git show` of absent commits); the 5 files re-run
  green (137/137) after fetching those commits. clearing-relief 12/12.
- rental-customize-discovery standalone: 52/52, 89.9 s, under the unchanged 90 s limit; BC-0 touches no compile path.
- expected-red validate + run: 6/6. Full CI: pending (rides a train).

## Test it yourself
1. `node --import tsx --test test/unit/clearing-relief.test.ts` -> 12 pass.
2. `node test/helpers/expected-red.mjs run --manifest test/evidence/BC-0.expected-red.json` -> 6 reds reproduced.

## Filed
- P2P-1 and IV P1 to import `roundHalfUpRatio` from `clearing-relief.ts` when they rebase onto it (am. 7).

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "BC-0",
  "base": "5ea65f0fd7e49eeb23b5e5fc263450df9d069964",
  "head": "9c8dbc87220504f3ca8c0b516cfd0124adb358c4",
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
