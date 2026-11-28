# BILLING-1-s3a-ii-c — time billed in advance (slice e) and amount discounts (slice f)

Status: built on packet/BILLING-1-s3a-ii-c, stacked on packet/BILLING-1-s3a-ii-b at 0e86a18e4 (train-ready, not yet on main). Tier: **Critical** (money), build mode (rule 24). No migration. No packet-own full run: the train run is the full run.
Design: note `notes/BILLING-1-s3a-ii` (§2, time in advance), its Mythos design read (amendments 2, 3, 5), the s3a-ii-b review (note 3), and the orchestrator rulings of 2026-11-28.
Rung: surface reader 59, `BILLING_ADVANCE_TIME_READER`, assigned at TRAIN-AC (provisional 58: s3a-ii-b took 57 at TRAIN-AB and WORKFLOW-3 s1b took 58 at TRAIN-AC). Calculation stays v5. Rule 21(c): no preceding-binary proof; the gap is listed in FIRST-TENANT-OWED.md.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46185782400

## Claims (slice e)
1. A `time` component may state `timing.when: advance`. The cumulative time line is priced over actual active time united with the agreed interval, from the anchor to the end of the latest owed invoice cycle, clipped to the agreed end. The owed cycles are those of the plan's cadence that opened at or before the review instant and before the service end. E6 (CAD 30 a day, weekly cycles, agreed 10 days): day 0 210.00; day 7 300.00 cumulative. An open-ended agreement bills each whole next cycle.
2. keepPaidPeriod: an early return never shrinks an opened cycle. Returned on day 5 under `actualEnd`, the bill stays 210.00 and the second cycle never opens.
3. Overrun: actual use past the floor is billed in arrears, on top. Returned on day 12, the bill is 360.00, in the review that reaches the return.
4. Held terms (orchestrator rulings, 2026-11-28):
   - Once every band is returned, the held end caps the floor and falls due at the return. The held end is an early-return term, or the agreed end under `agreedEnd`. This mirrors a fee term, which falls due at the service end.
   - A cycle that opens after the return adds no floor of its own.
   - Open-ended agreement with a 10-day term, returned on day 3: 300.00, due on day 3, and never 420.00.
   - A cycle that opened before the return stays whole: returned on day 8, the bill is 420.00 with or without the term.
5. Refused:
   - advance time without an invoice cadence;
   - advance time under the advance-fee source rules, which are now shared by both kinds: no interval or service-use source, a periodMeter plan, or service use without `earlyReturn`;
   - a `perBilledPeriod` meter that names advance time;
   - more than one quantity band, at rating.
6. Review note 3: a hold starts only once every band is returned. A band still in use keeps the agreed floor and its actual coverage for later cycles (135.48, not 87.10).
7. Byte stability: the s3a-ii-b E3 waiver quote and the E1m review digests are pinned. The slice-a and v4 pins are unchanged.

## Claims (slice f)
8. Amount discount on `fixed` and `meter`: `{kind: amount, amount: <money slot>, reason}`.
   - It is taken once per occurrence after quantity, never prorated, and clamped at zero.
   - Evidence: `amount`, `rateVersion`, gross, and discount exact and in cents.
   - E4: 75.00 - 10.00 = 65.00. With 100.00 off, a 0.00 line carries a 75.00 discount.
   - Refused on `time`. A money slot is required.
   - Refused on a `meter` whose allowance is not `perCycle` (orchestrator ruling on the slice-f review's owner note): per pricing window, CAD 10 off over 30 day windows would take 300.00 off one monthly invoice. Per-window amounts need an owner ruling.
   - Rung 59 admits it beside advance time; rung 57 parses percent discounts only.

## Fix round (slice e Mythos review: MERGE with notes)
1. Owed to s3b, recorded in ADR-0083: a forward-dated table published between reviews could re-price an advance floor window that was already billed. Every later review must carry the term pins of the billing review, including windows after its review instant. This is a FIX if anything is issued before s3b.
2. Fixed: a `perPricingWindow` minimum is refused beside advance time, because it would charge a whole window's minimum on a window the floor only touches.
3. Owed to s3b, recorded: the `advance` list names opened cycles, which can disagree with the time line's period end once a hold or an agreed end clips the floor. No amount is affected.
4. Owed to s3b (negative advance difference): a back-dated return, or a new pickup after a held return, shrinks an opened floor.
Pins: the E3 waiver and E1m digests were measured on the unchanged s3a-ii-b tip (0e86a18e4) before any slice-e edit.

## Decisions
- Held time is due at the return. The orchestrator ruled against trickling it in over later cycles, so fees and time agree.
- The `billing-timing-advance-time` control and its test assertion are re-pointed at the new cadence refusal, because advance on time is now admitted. Four other controls are re-pointed at the moved text.

## Rules 16, 17
(a) Period rent in advance suits equipment rental, storage, coworking desks, vehicle leases and room hire. (b) Any time component on an interval or service-use source can use it unchanged. (c) Narrower: one quantity band per advance time line.

## Controls (rule 24; 11 new, 5 re-pointed)
New: billing-time-advance-floor, billing-time-agreed-end-clip, billing-time-keep-paid-period, billing-time-overrun-on-top, billing-time-held-cycle-no-floor, billing-time-held-due-at-return, billing-held-from-every-band, billing-advance-time-reader, billing-amount-discount-net, billing-amount-discount-reader, billing-amount-discount-meter-per-cycle.
Re-pointed: billing-timing-advance-time, billing-advance-arrears-closed-only, billing-timing-absent-pause, billing-timing-service-use-early-return, billing-pricing-reader.
All of them reproduced and restored with the local harness.

## Test it yourself
`node --import tsx --test --test-name-pattern='B2 time|review note 3|s3a-ii-c|B13 amount' test/integration/billing-rules.test.ts`

## Review focus
1. `advancedThrough` and `heldThrough` in quote.ts: the floor, the agreed-end clip, the held end, and `committedFrom` across several bands.
2. The advance-only path for time: an empty arrears prefix, the separate window list, and the line period end.
3. The hoisted source refusals in canon billing.ts.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "BILLING-1-s3a-ii-c", "base": "0e86a18e4185c6f5422d772fd12b3067765cd5e6", "head": "5c7ecae617033563b1161aa1f2c6342589fe576d", "changedPaths": ["docs/decisions/ADR-0083-period-and-usage-billing.md", "docs/execution/packets/BILLING-1-s3a-ii-c.md", "docs/execution/packets/BILLING-1.md", "packages/canonical-model/src/billing.ts", "packages/customization/src/render.ts", "packages/domain/src/billing/arrears.ts", "packages/domain/src/billing/quote.ts", "packages/postgres-provider/src/billing-quote.ts", "packages/runtime/src/request-runtime-view.ts", "test/evidence/BILLING-1.expected-red.json", "test/fixtures/g2/language-conformance/coverage-decisions.json", "test/integration/billing-rules.test.ts", "test/postgres/request-runtime-view.test.ts"], "symbols": [{"path": "packages/canonical-model/src/billing.ts", "name": "hasBillingAdvanceTime"}, {"path": "packages/domain/src/billing/quote.ts", "name": "isAdvanceTime"}, {"path": "packages/canonical-model/src/billing.ts", "name": "hasBillingAmountDiscount"}]}
```
