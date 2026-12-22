# SCHED-SPREAD-1 — one pure Spread computes every schedule's dated lines to the cent

Status: AMENDED (fix round done; full CI rides a train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48755472356
Wave 1 of REVREC-ASSETS. Branch `packet/SCHED-SPREAD-1` from `origin/packet/TRAIN-3` `5ea65f0fd`. Design: `docs/design-notes/REVREC-ASSETS.md` on `origin/packet/REVREC-ASSETS-DESIGN`, amended by its design read (7, 8, 24) and the orchestrator ruling of 2026-12-11. No migration, no Critical path, no database write, no writer call. Stops taken: none.

## Claims
1. `packages/domain/src/schedules/spread.ts` is pure: (inputs) -> `SpreadLine[]` (`seq`, civil `through`, `amountMinor`, `cumulativeMinor`, BigInt minor units). Every method is a floored cumulative `C_k` with `C_n = T`; a line is `C_k - C_(k-1)`; no floating point.
2. Methods: `spreadDaily` (ADR-0093 §4, month-end grid), `spreadEqualPeriods`, `spreadStraightLine`, `spreadDecliningBalance`, `spreadReleases` (milestone/progress, `floor(T x released/q)`), `spreadManual`; `spreadSchedule` dispatches on `method` as data.
3. Equal periods (amendment 7): every line is floor(T/n) or floor(T/n)+1, cumulative exact, total exact. Oracle B pinned, all 36 lines (line 2 277.78, line 5 277.77, after 10 months 2,777.77, after 36 10,000.00).
4. Golden A (daily 1,200.00 over 365 days) pinned, all 13 lines, sum 1,200.00.
5. Ruling as owner settings: `DEPRECIATION_CONVENTIONS` `fullMonth` (Recommended: the month placed in service counts whole, `linesBeforeDisposal(lines, disposal, convention)` counts the disposal month none and refuses any other convention with `SPREAD_CONVENTION_UNSUPPORTED`) and `actualDays` (straight line = daily over [in service, + life)); `DECLINING_BALANCE_FORMULAS` `yearlyOpeningValue` (Recommended: yearly rate x opening value of the asset year / 12) and `monthlyCompound` (design text: 250.00, 243.75, 237.65 pinned).
6. Amendment 8: goldens B and C state "in service on the 1st"; a second golden covers a 2027-01-15 start (full month: identical 36 lines; actual days: 37 lines, first 155.10). Golden C: disposed in month 11 -> accumulated 2,777.77, gain on 8,000.00 = 777.77.
7. Declining balance never crosses salvage; the last month of life takes the remainder to salvage; with `switchToStraightLine` the rest is equal periods from the first month straight line exceeds the declining amount (pinned: 4,900.00 over 36 -> 136.11); equality does not switch (pinned: 7.56 / 57 months / 0.79 monthly compound, month 40 = 0.04).
8. Negative and zero inputs refuse by name (`ScheduleSpreadRefusal.code`): `SPREAD_TOTAL_NEGATIVE`, `SPREAD_TOTAL_ZERO`, `SPREAD_PERIODS_NOT_POSITIVE`, `SPREAD_SALVAGE_NEGATIVE`, `SPREAD_SALVAGE_NOT_BELOW_COST`, `SPREAD_RATE_INVALID`, `SPREAD_AMOUNT_NEGATIVE`, `SPREAD_RELEASE_NOT_POSITIVE`, plus `SPREAD_RELEASE_EXCEEDS_TOTAL`, `SPREAD_MANUAL_SUM_MISMATCH`, `SPREAD_MANUAL_EMPTY`, `SPREAD_DATES_NOT_INCREASING` (manual same day, release out of order), `SPREAD_AMOUNT_NOT_MINOR_UNITS` (a non-BigInt amount), `SPREAD_DATE_INVALID`, `SPREAD_RANGE_EMPTY`, `SPREAD_PERIODS_TOO_MANY`, `SPREAD_CONVENTION_UNSUPPORTED`.
9. Seeded property tests: 1,600 cases (equal periods 600, daily 400 with the end drawn after the start, declining 300, releases 300), each asserted to reach an independent rational oracle (`test/helpers/schedule-spread-oracle.ts`: `Date.UTC` days, exact fractions, no shared code): Σ = T, no negative line, cumulative equal line by line.
10. `spreadSchedule`: each of the six arms is asserted equal to its direct call; an unknown method refuses.

## Decisions
- Shared helper: GL-CLOSE-FX-DESIGN (M-ACCRUE "spread schedule") and INV-VALUATION-DESIGN (P1 rounding allocator, a different job) are design-only; no spreading code exists on any pushed branch. This is the one helper; ACCRUE-1 consumes it (amendment 1).
- Asset year = 12 months from the in-service month (not the fiscal year) for `yearlyOpeningValue`; accountant to confirm with the rest of the ruling.
- Declining balance with `actualDays` refuses (`SPREAD_CONVENTION_UNSUPPORTED`): the ruling is whole months.
- Zero-amount lines are allowed (amendment 9 gives them a stored `skipped` disposition in SCHED-CORE-1); a zero total is refused.
- `actualDays` end = same day `lifeMonths` later, clamped to month length (Jan 31 + 1 = Feb 28/29).
- At most 1,200 lines (100 years) per schedule; the daily grid counts a stub line against the cap, so a 1,200-month actual-days life starting mid-month refuses `SPREAD_PERIODS_TOO_MANY` (review 7: documented, the cap is not raised).
- `spreadManual` is the pure line check behind design §12 row 2's create-by-hand operation (SCHED-CORE-1 consumes it); no calculation of its own (review 8).
- Disposal under `actualDays` refuses rather than computing a daily cut-off (review 1, ruling's first option); a daily cut-off is for the disposal packet if the setting is ever chosen.
- Assistant `previewSchedule` (§12 row 1) is not built here: the charter is the pure calculation; the operation belongs with SCHED-CORE-1 / SCHED-READS-1 under amendment 24.

## Controls
`test/evidence/SCHED-SPREAD-1.expected-red.json` (15 entries; all reproduced and restored on `a18d10e6f` (same tree as `26513cc19`), `expected-red: OK`):
- `spread-per-line-rounding` -> claim 1/4 (golden A sum).
- `daily-elapsed-exclusive` -> claim 4 (January 55.89).
- `equal-periods-excess-at-end` -> claim 3 (oracle B pins).
- `declining-last-line-remainder` -> claim 7 (Σ = cost - salvage).
- `declining-opening-value-formula` -> claim 5 (ruled 250.00 x 12, 175.00 x 12).
- `declining-salvage-floor` -> claim 7 (never crosses salvage).
- `full-month-disposal-month-counts` -> claims 5/6 (golden C).
- `negative-total-refusal-removed` -> claim 8.
- `disposal-any-convention-cut` -> claim 5 (actual-days disposal refused; review 1).
- `declining-switch-removed`, `declining-switch-on-equality` -> claim 7 (switch and its boundary; review 4).
- `equal-periods-per-line-floor` -> design C2 (100.00 over 3 sums to 100.00; review 6).
- `dispatch-declining-to-straight` -> claim 10 (review 3).
- `release-date-order-removed`, `manual-same-day-accepted` -> claim 8 (review 5).

## Gates
- Local (fix round): typecheck, eslint, prettier clean; `test/unit/schedule-spread.test.ts` 19/19 (1.4 s); test:unit 1561/1561 (unshallowed clone); `node scripts/regen-shared.mjs` nothing to regenerate (`--check` current).
- Full CI: pending; rides a train. No PR opened.

## Test it yourself
1. `git checkout packet/SCHED-SPREAD-1 && corepack pnpm install`
2. `node --import tsx --test test/unit/schedule-spread.test.ts` -> 19 pass.
3. `node --import tsx -e "import('./packages/domain/src/schedules/spread.ts').then(m=>console.log(m.spreadDaily({totalMinor:120000n,start:'2027-01-15',endExclusive:'2028-01-15'}).map(l=>l.through+' '+l.amountMinor)))"` -> 13 lines, 5589 ... 4603.
4. `node test/helpers/expected-red.mjs run --manifest test/evidence/SCHED-SPREAD-1.expected-red.json` -> 15 reds reproduced and restored.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SCHED-SPREAD-1","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"a18d10e6f08474f0fb7f48976197099edf820305","changedPaths":["package.json","packages/domain/src/index.ts","packages/domain/src/schedules/spread.ts","test/architecture/repository-hygiene.test.ts","test/evidence/SCHED-SPREAD-1.expected-red.json","test/helpers/reachability-producers.ts","test/helpers/schedule-spread-oracle.ts","test/unit/schedule-spread.test.ts"],"symbols":[{"path":"packages/domain/src/schedules/spread.ts","name":"spreadDaily"},{"path":"packages/domain/src/schedules/spread.ts","name":"spreadEqualPeriods"},{"path":"packages/domain/src/schedules/spread.ts","name":"spreadStraightLine"},{"path":"packages/domain/src/schedules/spread.ts","name":"spreadDecliningBalance"},{"path":"packages/domain/src/schedules/spread.ts","name":"spreadReleases"},{"path":"packages/domain/src/schedules/spread.ts","name":"spreadManual"},{"path":"packages/domain/src/schedules/spread.ts","name":"spreadSchedule"},{"path":"packages/domain/src/schedules/spread.ts","name":"linesBeforeDisposal"},{"path":"packages/domain/src/schedules/spread.ts","name":"ScheduleSpreadRefusal"},{"path":"packages/domain/src/schedules/spread.ts","name":"DEPRECIATION_CONVENTION_RECOMMENDED"},{"path":"packages/domain/src/schedules/spread.ts","name":"DECLINING_BALANCE_FORMULA_RECOMMENDED"}]}
```
