VERDICT: FIX

Nothing was executed: the sandbox refused every `node` run, so the 10 tests, the 7 controls and the cited gates are traced by hand only. The arithmetic itself has no defect I can find: all money is bigint cents, intermediates are exact rationals, and the only rounding is the floor of the maximum (the remainder stays in UCC). Oracle D, the 60,000.00 variant, 9,917.80 and the 7,000.00 terminal loss all check by hand.

1. **`test/unit/cca-pool.test.ts:130-157` — two controls cannot be told apart.** `cca-net-additions` and `cca-proceeds-lowest-factor-first` (`cca.ts:261-271`) kill the same test with the same output. The fixture sits in 2025, where the eligible factor is 1, so that group's weight (factor − 1) is 0.
   - Example: both mutants give adjustment `-500000` and maximum `930000n`, so each kill pattern matches either mutant.
   - Fix: move the fixture to 2020 (factor 1.5). Correct is then 11,400.00, gross additions 10,800.00 and reversed order 10,200.00; pin each control to its own figure.

2. **`packages/domain/src/bookkeeping/cca-catalog.ts:122-135` — catalog rates are not pinned (claim 7, "append-only").** Only classes 8 and 10 have a rate asserted. The grid oracle reads `row.rate` from the catalog itself (`cca-pool.test.ts:404`), and the catalog test checks only `/^0\.\d+$/`.
   - Example: change class 50 from `'0.55'` to `'0.50'`, or class 17 from `'0.08'` to `'0.80'`, and no assertion sees it.
   - Fix: pin the full table of class, rate, factor boundaries and factors exactly as listed in the record for the accountant, plus `catalogVersion`.

3. **`packages/domain/src/bookkeeping/cca.ts` — refusals that are claimed or guard money have no test.** A grep of `test/` finds zero hits for `amountInvalid`, `factorUnknownForDate` or the schedule refusals.
   - `:193-199` negative amounts. Example: an addition of `-500_000n` would lower UCC by 5,000.00 if the guard were removed, and nothing reds.
   - `:213` year-length bounds. The only case is 396 days; "under 1" (claim 4) and the 371/372 edge are untested, so changing 371 to 380 passes.
   - `:222` day before the year start, and `:249` disposal day. Only an addition on the end day is tested (claim 6).
   - `:342-348` non-consecutive years or a class change in `ccaPoolSchedule`. Example: 2017 followed by 2019 would chain silently.
   - Fix: one assertion per refusal, and a control for the negative-amount guard.

4. **`test/evidence/CCA-1.expected-red.json:114-129` — the `cca-own-rule-classes-refused` control does not show the harm it claims.** With `if (refused)` disabled, class 10.1 is still refused, as `cca.classUnknownForDate`; nothing is "computed as a pool".
   - Example: the mutant changes only the refusal name.
   - Fix: in the test, pass `rows` containing a `10.1` pool row through the second parameter and assert it is still refused, so the mutant yields `10.1: computed`.

5. **`cca.ts:295` — the code is narrower than record claim 5.** The record says "any claim in a recapture or terminal-loss year is refused", but the guard is `claimMinor > 0n`.
   - Example: `claimMinor: 0n` in a recapture year is accepted and returned with `claimSource: 'person'`. The recapture-year refusal is also untested (only terminal loss, `:231`).
   - Fix: reword the claim to "a claim above 0", and add the recapture case.

6. **`cca.ts:135-142` — a malformed addition or disposal day is refused under the wrong name.**
   - Example: `availableForUseDay: '2027-02-30'` throws `cca.taxYearInvalid`.
   - Fix: add a day-specific code, or use `cca.dayOutsideTaxYear`, and test it.

7. **`cca.ts:286-289, 324` — the maximum is not capped at the undepreciated amount.** This is safe for catalog v1 (worst case 0.55 × 1.5), but `rows` is a parameter and the record floats modelling class 12 (100%).
   - Example: a row with rate `'1'` and factor `1.5`, with a 10,000.00 addition, gives maximum 15,000.00 and closing UCC −5,000.00.
   - Fix: take `min(maximum, undepreciated)` and test it.

8. **`cca-catalog.ts:15,117` — `CCA_CATALOG_VERSION` is exported but unused.** `pooled()` and the refused list hardcode `1`.
   - Example: bumping the constant to 2 changes no row.
   - Fix: use the constant, or delete it.

9. **`docs/execution/packets/CCA-1.md:5,33` — the record's design sources cannot be checked from this branch.**
   - Example: the design note and design read exist only on `origin/packet/REVREC-ASSETS-DESIGN` (`6e750e0b3`, `44137f83f`). Amendment 20 and §12 row 8 say "catalog tables"; the record ships code constants under a "packet allowance" for which no charter is in the tree.
   - Fix: cite the charter line or the orchestrator's confirmation in the record.

10. **`docs/execution/packets/CCA-1.md:4,48-50` — gates are local only.**
    - Example: "CI tier: full (pending)" with no PR run URL is ineligible for the queue under AGENTS §5. The "pre-existing on TRAIN-3" hygiene red is not in the TRAIN-3 record, though `test/architecture/preflight.test.ts:163` does skip that test.
    - Fix: add the run URL before queueing. To reproduce tests, controls and my extra mutations in one go, approve `node /tmp/claude-1000/-tmp-claude-1000-mythos-work/a8e12de0-27c8-4f4d-9476-2ba7a68a18bd/scratchpad/tools/mutate.mjs`.

Scope is clean: two new source files, one test, one manifest, the record and three derived list entries. There is no migration, writer call or Critical path, and the arithmetic names no class.

For the owner:
The tax-depreciation calculation is correct to the cent on every figure I could work by hand, but I could not run it here, and several of its safety checks have no test, so a wrong rate or a negative amount could slip in later unnoticed.
It needs a short tests-and-wording pass (about half a day) and a green CI run before it merges; your accountant still has to confirm every rate and date in it.

## Orchestrator ruling (2026-12-11)
FIX: every finding adopted (arithmetic itself found sound). Finding 7: cap the maximum at the undepreciated amount. The reviewer could not execute; the fix lane runs every control and records that each reds.
