VERDICT: FIX

Blocking: 1 and 2. The rest are small and can ride the same fix commit.

1. **`packages/domain/src/schedules/spread.ts:470-479` — `linesBeforeDisposal` applies the full-month rule to any lines, including an actual-days schedule.** It takes no convention and refuses nothing, so the other owner setting gets a silently short amount.
   - Example: 10,000.00, 36 months, `actualDays`, in service 2027-01-15, disposed 2027-11-20. It returns 10 lines, accumulated 2,645.98; daily through 11-19 is 2,819.34, so the gain is overstated by 173.36.
   - Fix: take the convention as a parameter and refuse anything but `fullMonth` with `SPREAD_CONVENTION_UNSUPPORTED` (or compute the daily cumulative through the disposal day); add a test and a manifest entry.

2. **`docs/execution/packets/SCHED-SPREAD-1.md:16` — claim 9 ("1,600 cases match an independent rational oracle") is not true.**
   - `test/unit/schedule-spread.test.ts:494-495` skips every draw where end ≤ start or the span is over 99 years: 206 of the 400 daily cases reach an assertion.
   - `test/unit/schedule-spread.test.ts:542-558` (300 release cases) calls no oracle; it checks only the sum and sign.
   - Oracle-compared cases are 600 + 206 + 300 = 1,106.
   - Fix: draw the end after the start so all 400 run, add a release oracle, or correct the number and wording.

3. **`spread.ts:496-516` — `spreadSchedule` is tested on one arm only (`schedule-spread.test.ts:336`, `equalPeriods`).**
   - Example: making the `daily` arm return `[]`, or routing `decliningBalance` to straight line, leaves 15/15 green.
   - Fix: one assertion per arm that the dispatch equals the direct call.

4. **`spread.ts:381` — the switch-to-straight-line boundary is unpinned, and claim 7's switch has no manifest entry.**
   - Example: changing `>` to `>=` leaves 15/15 green but changes real output. Cost 7.56, 57 months, rate 0.79, `monthlyCompound`: month 40 is 0.04 in the code and 0.03 in the mutant (50 of 40,160 inputs differ).
   - Fix: pin one equality case and add a switch entry to `test/evidence/SCHED-SPREAD-1.expected-red.json`.

5. **`spread.ts:422-423` and `:452` — two refusal branches named in claim 8 have no test.**
   - Example: deleting the release date-order check leaves the suite green; so does relaxing manual `<=` to `<` (two lines on the same day).
   - Fix: add both cases to the refusal test at `schedule-spread.test.ts:437-469`.

6. **`test/evidence/SCHED-SPREAD-1.expected-red.json` — design control C2 is absent.** Design §12 row 1 gives this packet C1 and C2 (Σ ≠ T on equal periods of 100.00 over 3).
   - The 33.33 / 33.33 / 33.34 pin sits inside the test titled "manual amounts…" (`schedule-spread.test.ts:335-348`) and no entry targets it.
   - Fix: move the pin to its own test and add the entry, or say in one record line why C2 is void under cumulative flooring.

7. **`spread.ts:151-152` vs `:283` — the 1,200 cap is applied twice with different meaning.**
   - Example: straight line, `actualDays`, life 1,200 months, in service 2027-01-15 is refused `SPREAD_PERIODS_TOO_MANY` (1,201 grid lines); the same asset in service on the 1st, or under `fullMonth`, is accepted.
   - Fix: allow one stub line beyond the cap in the grid, or document the refusal.

8. **`spread.ts:434-464` — `spreadManual` is not in design §2.1's method list or §12 row 1, and the record cites no authority for it.** The charter is not in the tree, so I could not check it.
   - Fix: cite the charter line in Decisions, or move it to SCHED-CORE-1 (create-by-hand).

9. **`spread.ts:172-173`, `:187-188` — a non-BigInt amount is refused under the wrong name.**
   - Example: `equalPeriodAmounts(100, 3)` refuses with `SPREAD_TOTAL_NEGATIVE`; a numeric salvage of `0` refuses with `SPREAD_SALVAGE_NEGATIVE`.
   - Fix: give it its own code, or reword claim 8.

**What I ran**
- Reproduced in a scratch copy with Node type-stripping and my own mutation script (not tsx, not the repo's `expected-red.mjs`): the test file is 15/15, and all 8 manifest controls go red with their expected text.
- A 20,000-case brute force on declining balance found no broken sum, negative line or salvage crossing.
- Goldens A, B and C, the declining-balance figures and the remainder placement match the design, amendments 7 and 8, and the ruling. All arithmetic is BigInt.
- Not re-run: typecheck, eslint, prettier, the 1,473-test unit run and `regen-shared --check`.
- Status, not a defect: CI is pending with no PR, so the packet is not queue-eligible under AGENTS §5.

**For the owner**
- The calculation is right to the cent everywhere it is used today. Two things need fixing before merge: the helper that cuts depreciation at a sale gives a short figure if you ever choose the "actual days" setting, and the record overstates how many checks compare against the independent calculation.
- One for your accountant, not a bug: without the straight-line switch, declining balance leaves everything unwritten for the final month (10,000.00 at 30% over 36 months ends with a single 3,552.50 month), exactly as the design says.

## Orchestrator ruling (2026-12-11)
FIX: every finding adopted. Finding 1: refuse any convention but fullMonth in linesBeforeDisposal with SPREAD_CONVENTION_UNSPECIFIED-style code SPREAD_CONVENTION_UNSUPPORTED unless the daily cumulative through the disposal day is computed exactly; either way a test and a manifest entry. Finding 2: make all 400 daily cases run and add a release oracle (preferred over rewording).
