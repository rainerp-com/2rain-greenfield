# BILLING-BINDINGS-1B2 — bill from booking possession (slice 1b, part 2)

Status: STOPPED (c) — built; full CI green except the repository-wide secret scan, red from another branch's leak
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48031044629

Branch `packet/BILLING-BINDINGS-1B2` from origin/main 4588d4711. Tier Critical (billing, money). Design `docs/design-notes/BILLING-BINDINGS.md` §1, §2.1, §3.1 step 4, §4 R6/R7/R18, §8 races, §14 A4/A5; part 1 `BILLING-BINDINGS-1B.md`; precondition BOOKING-SLOT-2 (#212). No migration, no reader rung, no new shard (postgres-57: 300 + 170 s), no drafter change (the dated `bindRatePlan` exception stands). Stop: STOP (c), see Gates. A5 composed with Generate unchanged (no STOP (c)).

## Claims
1. `bindRatePlan` takes `source: { kind: 'bookingPossession', slotId, earlyReturn? }` (additive union variant; 1a members parse unchanged). Applied, it writes `arrearsSource {kind: 'evidenceQuery', queryId: <own>_bookings, protocol: service_use_v1, subjectId: slot, earlyReturn?}` and otherwise exactly what the agreed-dates member writes (unit "booking possession binds the tracked slot": every package key equal but the source; compiles).
2. R7: the slot must pass the public `serviceUseProvider(BOOKING_USAGE_BINDING).subjectProblem` (tracked, owned by the billed type, in the plan's unit), read through the owner bookings read whose owner query is the type's `_get`. A scheduled slot, another slot, another unit, or no slot: `Choose a tracked booking slot that {type} owns, in {unit}.` R6: a quantity beside possession: `Booking possession bills the quantity booked; remove the quantity field.` (unit, exact text). R18 flipped: the variant parses; an unknown key in it does not.
3. A5 on PostgreSQL, every member through Customize (agreement, Equipment, tracked Equipment role, fee note, plan, binding): Hold, Confirm, Hand over (an assistant without a confirmation grant is refused `SEMANTIC_OPERATION_CONFIRMATION_REQUIRED`), Return, Generate. Late return (agreed 3 days, held 4): one line 120.00, issued at 120.00; a second Generate adds nothing. Early return (agreed 5, held 2): 60.00. Hand-over recorded a day later with a reason (role bound 2 days): 90.00 from when it happened; three days back is `booking.effectiveTimeOutsideBound`.
4. Return recorded while Generate runs (after both reviews read the open possession, before the draft header commits): Generate refuses `billing.sourceChanged`, drafts nothing; the retry drafts the closed first week (210.00).
5. Return after the draft, before Issue: Issue refuses `openItem.lineSourceChanged`; the next Generate withdraws the stale line, drafts it again, and that note issues.
6. Preview names the possession: "from each hand-over of the booked “Equipment” to its return, in cycles, from the agreed …", and the early-return rule in one sentence. Audit S17 flips to accepted (rental-customize-discovery, on the tracked Unit role of S12b).

## Decisions
- The usage query is the slot member's `<own>_bookings` (same read model, binding, owner query, own read grant), recorded as `ids.usageQueryId`; the member mints no second usage query or grant. Design §1 row amended in place.
- No product change to Generate, Issue, Booking or the compiler: A5 composed as designed.
- The PostgreSQL clock is Booking's `booking_now()` held by the test (BOOKING-SLOT-2's method) on local midnights 3-12 days back, so weekly cycles have closed and amounts are exact; each case books its own unit.
- The Generate race is made deterministic by a lock on the fee-note table taken from a separate client: Generate blocks at its header insert after both reviews; the Return is recorded; the lock is released.
- `billing-drafts-fixture` gains `possession` (member-built slot + binding; plan unit `each`, time in arrears); `billing-drafts-world` names the role's operations and creates Equipment records for it.
- `authoring-rules.ts` gains one clause on possession (drafter prompt text).

## Controls (`test/evidence/BILLING-BINDINGS-1B2.expected-red.json`, 3)
`bb1b2-possession-billed-as-agreed-interval` (the member writes the agreed-dates source) -> all five PostgreSQL cases (wrong amount on late, early and back-dated returns; no use cursor, so neither race refuses). `bb1b2-use-cursor-fence-removed` (Generate skips the use-cursor comparison after the header) -> the Generate race case only. `bb1b2-tracked-slot-check-removed` (apply skips `subjectProblem`) -> the three R7 cases and "every accepted binding compiles". Run on CI: https://github.com/rainerp-com/2rain-greenfield/actions/runs/48031049172, all three killed as declared and restored.

## Gates
- Full CI on adc03a5d1 (code; only docs follow), the run on line 4: every job green (all PostgreSQL shards, postgres-57 with this file, unit, architecture, quality) except "Dependency and secret scans (remainder)": gitleaks over every branch found 1 leak; "Executed-file reachability" and "CI gate" fail only on that job. Not this branch: gitleaks 8.30.1 with `.github/security/gitleaks.toml` over `origin/main..HEAD` finds none. The same job fails on UNIT-DOWN-1 (48033493469), SIGN-SLOT-CUSTOMIZE-S1 (48031565449) and CI-QUALITY-SPLIT (48034955147) since about 09:38 UTC; runs started before then passed. The CI checkout showed `packet/ERROR-SURFACE-1` as a new branch at that time.
- Controls (evidence.yml, controls mode): https://github.com/rainerp-com/2rain-greenfield/actions/runs/48031049172 green. Files mode (PostgreSQL possession, billing-binding-customize, rental-customize-discovery): https://github.com/rainerp-com/2rain-greenfield/actions/runs/48029833960 green.
- Local: typecheck, eslint, prettier clean; `check-expected-red.sh` validates and `--run bb1b2-tracked-slot-check-removed` reproduced its four kills. `test:unit` 1158 pass and 14 fail in the shallow clone (`git show` of old commits); after `git fetch --unshallow` those five files pass (137/137). No PostgreSQL or architecture suite locally.

## Test it yourself
1. `node --import tsx --test test/unit/billing-binding-customize.test.ts` (about 1 min).
2. `corepack pnpm dev`, open Customize. Build "Equipment" (Name) and "Rental order" (Name, Currency, Starts at, Ends at, a required Customer link), both company-owned; a receivable "Invoice" with lines. Ask: "Each rental order books one equipment unit; we record when it goes out and comes back." Approve and Activate.
3. Add a rate plan per day, unit `each`, and bind it to Rental order billing "booking possession" on the Equipment role, drafting Invoice. The preview says it bills each hand-over to its return. Try a quantity field: refused in words.
4. On an order: Hold, Confirm, Hand over, Return two days later; Generate charges drafts the days held.
5. Automated with Docker: `node --import tsx --test test/postgres/billing-binding-possession.test.ts`.

## Owed
- Once the leak is gone from the remote, dispatch full CI on this branch again; when green, set line 3 to `Status: BUILT` and line 4 to that run.
- An open booking billed "to now" through Generate's advance path is not exercised (the cases bill closed weekly cycles); `earlyReturn` is proven at unit level and by RENTAL-INVOICE-JOURNEY-1's hand-built release, not on a member-built one.
- Slice 2 (drafter catalog): offer only tracked slots of the billed type (A11).
- Re-measure the possession file's seconds (estimate 170 s) from the reachability artifact.
- A Critical read when the range passes 400 lines (product diff about 150).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILLING-BINDINGS-1B2","base":"4588d471175cd6ef401f51ad62a2ecc0edba4841","head":"e8a79f1990289fd77ea03396be3e65947604cd6d","changedPaths":["docs/design-notes/BILLING-BINDINGS.md","docs/execution/audits/RENTAL-CUSTOMIZE-GAPS.md","packages/customization/src/apply/billing-binding.ts","packages/customization/src/authoring-rules.ts","packages/customization/src/billing-binding.ts","packages/customization/src/render.ts","test/evidence/BILLING-BINDINGS-1B2.expected-red.json","test/helpers/billing-drafts-fixture.ts","test/helpers/billing-drafts-world.ts","test/postgres/billing-binding-possession.test.ts","test/unit/billing-binding-customize.test.ts","test/unit/rental-customize-discovery.test.ts"],"symbols":[{"path":"packages/customization/src/apply/billing-binding.ts","name":"bindRatePlan"},{"path":"packages/customization/src/billing-binding.ts","name":"deriveBindingIds"},{"path":"packages/customization/src/render.ts","name":"billingBindingSentence"},{"path":"test/helpers/billing-drafts-fixture.ts","name":"possessionSlotPatches"}]}
```
