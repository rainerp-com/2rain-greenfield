# EARLY-OUT-1 — a unit picked up before the agreed start is billed without waiting for it to come back

Status: STOP (review round 1 says REVISE at 895846d5e; its fix round is running on this branch)
CI tier: pending full
Branch `packet/EARLY-OUT-1` from `packet/BATCH-256` 696149f3f with `packet/RATE-START-1` 7854c738e, then 48c013864 (review round 2 done), merged. Money: Critical. No migration, permission, grant, Customize change kind, AI exception or dependency. One surface reader rung (154, provisional).

## Review round 1 (REVISE at 895846d5e): open, being fixed by the fix lane on this branch
- **B1, true.** Under "Charge from the hand-over" a SECOND change of the start after a bill prices billed time again: only the first live line's start is kept. The lane's tests moved the start once, so its gates below did not see it.
- **B2.** The person who holds or hands over early is not told that the time is charged.
- Claims and gates below are the build lane's, for 895846d5e only. They do not cover the fix round's commits, which must run them again.

## What exists, what was missing, what is built
- Exists: a rule on the actual time refuses every bill when the hand-over is before the agreed start ("Change its start to ...").
- Missing: a contracted record cannot be changed while the unit is out, so a long hire picked up an hour early was billed only once it was back.
- Built: one optional choice on the price rule, "When it goes out earlier than agreed", stored as `earlyHandOver` beside `earlyReturn` in the existing `bindRatePlan` member.

## Design
- **The choice.** "Charge from the agreed start" (offered first: nothing is charged that was not agreed), "Charge from the hand-over" (the preview and the approver read that the customer pays for time before the agreed start), "Ask for the start to be changed first". The last is stored as nothing: it is what every rule already approved does, byte for byte.
- **One start, one place.** `serviceUseStart` (`service-use.ts`) puts the evidence's `anchor` on the agreed start or on the earlier hand-over before anything is counted. The 28-day clock, the pricing (one stretch, month by month, one price), fees, a minimum term, the days of a line, "charged so far" and Generate all read that one value.
- **Corrections.** Charged from the agreed start, a hand-over before it moves nothing. Charged from the hand-over, the start itself can move: each line keeps the start it was counted from (`fence.startedAt`, in the JSON it already stores). The next review moves the billed periods and their pinned prices to the nearest period of the new start, so after ONE change billed time keeps its price and one press still bills the next period (a second change: B1).
- **Back before the agreed start.** From the hand-over: the time out is billed, also before the agreed day has come. From the agreed start: refused in words, with the way to charge it, never a silent "nothing to charge".
- **Words.** "Out since 4 May, 08:00, charged from the agreed 09:00." comes first in the reason on the page, in the review and on the invoice line, for a rule with one price too. A long reason gives way to it.
- **A rule made again** under its own name with the other choice is refused while issued charges counted from the other start stand, by RATE-START-1's check for its two forms (`countedFromOtherStart` beside `otherFormLines`).

## Claims
1. PostgreSQL, through the page's own Generate charges, on records contracted by a stage of their own: out an hour early and still out after 28 days is billed 1,000.00 from 09:00 or from 08:00, as the rule says, and 2,800.00 under one daily price; a rule without the choice refuses with today's words and drafts nothing.
2. Back before the agreed start: 75.00 from the hand-over; refused from the agreed start, and the way out the sentence names bills 75.00.
3. Issued, voided and billed again: the same line. Corrected ONCE across the agreed start after an issued bill, both ways, with prices doubled since: the first bill stands and 56 days cost 2,000.00 at the first prices, in one press.
4. At random: 420 hires (229 early, 78 exact, 113 late) under seven price sets, three billing rhythms and both clock changes. The bills add up to one bill of the whole hire and, priced as one stretch, to the least cost found by a search of the test's own; no moment is on two lines. 320 hires billed, prices doubled, then corrected across the agreed start: 316 end at the first prices, 4 are refused as "needs a credit".
5. The form, preview, approver, assistant and staff worker carry the same choice. A form drawn before the choice still posts and keeps "ask".
6. An older program refuses a release that states the choice.

## Limits, listed
- **Several units**: three units on one booking are proven on the pure engine only. The form books one named unit per record, so PostgreSQL has one unit per record.
- **"Cannot be edited while out"** is BOOKED-STAGES-1's lock and not on this base. Here the record has a stage "Contracted" that limits its bookings.
- A record billed by two rules, one of them older: the older one still refuses all of it, by name.
- A recurring fee, charged from the hand-over: a corrected hand-over moves its periods, so issued fees must be voided first. It says so. The form makes no such fee.
- Meter readings taken before the agreed start stay pending when time is charged from it. The form makes no meters.
- The general Customize form for `bindRatePlan` offers neither this choice nor the early-return one; the signed-in price form and the assistant do.
- The booking itself still refuses a hand-over before the booked time, so an early one is booked from the earlier hour.

## For the owner ("Owner may change")
1. "Charge from the agreed start" is offered first. A rule already live keeps asking for the start to be changed: to choose, it is rolled back and made again, and then needs its prices again and refuses every hire already billed under it until those invoices are voided (review N1).
2. Back before the agreed start under that choice: refused with the reason, not billed at 0.00, so nobody misses that it was out.

## Join notes
- **BILL-AT-CAP-1** (only a trial merge was read, nothing was run; the review found that after a correction the two together bill nothing more, see its join notes): `startService` runs before `reachedPeriod`. In `timeChargeWords` both packets say something first: this one's `lead`, then its `early`, and both when nothing else fits. Keep the `handOver` branch of the catch in its `rate`. Keep both keys in the reader list. Run `early-out*` and its corrected test for all three choices.
- **BOOKED-STAGES-1** (feeb15226): `hoursNotBillable` must not say that early hours cannot be billed when the source has `earlyHandOver`; it must say from when they are charged (review B2). Add `billing.returnedBeforeStart` to `EDITS_RECORD`; `issuedChargesUnmatched(..., handOver)` says to void, so it takes its `ELSEWHERE` fact. Its form and three-in-one designs get the new control. Its line "not billed until the unit is back" then goes.
- **RATE-START-1**: its rung is 153 and its shards 252, 253 and 255 here; its rollback world is `billing-remade-world.ts`, because BATCH-256 has another `billing-rollback-world.ts`. My shard is 254.

## Controls (`test/evidence/EARLY-OUT-1.expected-red.json`; 10 of 10 red and restored in the sandbox, at 895846d5e)
`eo1-hour-before-start-charged`, `eo2-hour-before-start-left-out`, `eo3-old-rule-clamped`, `eo4-no-choice-becomes-a-choice`, `eo5-moved-months-priced-anew`, `eo6-old-reader-admits`, `eo7-approver-not-told`, `eo8-rule-remade-with-other-start`; on PostgreSQL `eo9-start-not-kept-with-line`, `eo10-line-silent`. No older control was run or re-pointed; `expected-red validate` finds the text of all 5,402.

## Gates (895846d5e, before the fix round; Node 22.22.2, sandbox PostgreSQL 16, no workflow dispatched)
- PostgreSQL, 31 files, 201 passed, 0 failed (node's counts): `early-out` 8 (new), `rate-start` 8, `-corrections` 10, `rate-rule-remade` 9, `rate-card` 18, `rate-price-form` 9, `customer-price-form` 15, `billing-binding-possession` 16, `-rollback` 11, `-interval` 4, `billing-hand-over-corrected` 1, `-start-moved` 1, `-drafts` 8, `-exchange` 1, `-many-bindings` 12, `-many-possession` 1, `-first-week-voided` 1, `-terms-compiler` 14, `-terms-cycle-journeys` 6, `-fee-rolled-back` 8, `-rate-card-fee-rolled-back` 1, `-weekly-fee-rolled-back` 1, `rental-invoice-journey` 5, `charge-so-far` 8, `-possession` 6, `-periods` 3, `-at-end` 3, `build-eval-rate-plans` 6, `engine-role-binding` 5, and clicked in the browser `owner-clicks-rental` 1 and `owner-clicks-rate-card` 1, which now choose "Charge from the agreed start".
- Before the last merge and on Node 22.24.0 only: `three-in-one-rental`, `-together`, `-one-unit`, `narrow-screens-charges`, `booking-slot-tracked`: 0 failed.
- Unit 3,808, integration 475, compiler 243, all with 0 failed. Architecture 403 passed, 6 failed: the same six fail on `packet/BATCH-256` here (the matrix and its lock want real Docker and a user other than root).
- Typecheck, production build, eslint and prettier on touched files, boundaries, app release, `regen-shared --check`, `expected-red validate`: green.

## Not verified
Full CI and GitHub's 256 MB database (the new file peaks at 122 MB). Whether the live assistant follows the guidance (no model call). `check:language-coverage` and `check:reachability` need a whole CI run.

## Test it yourself
1. Customize, "Price rule for ...": the actual time, "Every 28 days from the start". Leave "When it goes out earlier than agreed" on "Charge from the agreed start". Read the preview, send, approve, wait for Live, enter the prices.
2. Make a record that starts tomorrow, hold and hand over its unit today. Once 28 days are over, Generate charges bills it while it is out; the line begins "Out since ..., charged from the agreed ...".
3. Or run it (3 minutes), after `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`: `node --import tsx --test test/postgres/early-out.test.ts`.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "EARLY-OUT-1", "base": "993cf4a4cb87c7085998b8ef7035ea8ec8062942", "head": "895846d5ec554870f5b25241b3d9da14ce3b9bdd", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/component-registry.ts", "apps/web/src/staff-design-screen.ts", "apps/web/src/surface-runtime.ts", "docs/decisions/ADR-0083-period-and-usage-billing.md", "package.json", "packages/canonical-model/src/billing-charge-set.ts", "packages/canonical-model/src/billing-evidence.ts", "packages/canonical-model/src/billing-refusals.ts", "packages/canonical-model/src/billing.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/apply/billing-binding.ts", "packages/customization/src/billing-binding.ts", "packages/customization/src/booked-record-draft.ts", "packages/customization/src/early-start-words.ts", "packages/customization/src/index.ts", "packages/customization/src/pricing-window-words.ts", "packages/customization/src/rate-price-words.ts", "packages/customization/src/render.ts", "packages/domain/src/billing/arrears.ts", "packages/domain/src/billing/moved-start.ts", "packages/domain/src/billing/service-use.ts", "packages/postgres-provider/src/billing-generate.ts", "packages/postgres-provider/src/billing-quote.ts", "scripts/run-matrix.sh", "test/architecture/repository-hygiene.test.ts", "test/evidence/EARLY-OUT-1.expected-red.json", "test/evidence/RATE-START-1.expected-red.json", "test/fixtures/g2/language-conformance/decisions/EARLY-OUT-1.json", "test/helpers/billing-remade-world.ts", "test/helpers/early-out.ts", "test/helpers/owner-clicks-rental-designs.ts", "test/helpers/rate-hires.ts", "test/helpers/reachability-producers.ts", "test/postgres/early-out.test.ts", "test/postgres/rate-card.test.ts", "test/postgres/rate-rule-remade.test.ts", "test/postgres/rate-start-corrections.test.ts", "test/unit/early-out-sums.test.ts", "test/unit/early-out.test.ts", "test/unit/rate-other-form.test.ts"], "symbols": [{"path": "packages/domain/src/billing/service-use.ts", "name": "serviceUseStart"}, {"path": "packages/domain/src/billing/moved-start.ts", "name": "movedTermPins"}, {"path": "packages/customization/src/early-start-words.ts", "name": "earlyChargeWords"}, {"path": "packages/canonical-model/src/billing-charge-set.ts", "name": "countedFromOtherStart"}]}
```
