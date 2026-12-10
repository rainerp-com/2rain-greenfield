**FIX** (1 production item, low) — no harm path found: no wrong booking returned, no double return, no unit left out after the step says returned, no half commit, no permission or company bypass. One dead end where a pickup can never complete should be fixed or ruled before merge, as both S1 rounds did for the same kind of finding.

Read from `2bb908ca1` against base `506750fd6` (= `origin/main`). Nothing was run; the full CI run was still going and the record says BUILDING.

## Production defects

1. **A cancelled booking with a later start hides a real return, so the pickup can never complete (low).**
   - `db/migrations/0138_linked_step_return.sql:87-93` picks "the latest booking" in the role by `lower(agreed_interval) DESC` with no state filter. In S1 this fed a sentence only; in S2 it decides whether `alreadyReturned` can run (`:95`, `linked-step-runner.ts:160-170`).
   - Scenario A: the unit is returned by hand on the 4th. Someone then holds the same role on the visit for the 10th and cancels it. No booking is live, the latest by start is the cancelled one, and the review says "The booking on … was cancelled." with no token. Every later review says the same.
   - Scenario B: a booking for the 10th is cancelled, the rental is rebooked for the 4th, handed over and returned by hand. Same result.
   - Nothing wrong is written; the pickup is stuck until the step is removed in Customize.
   - No ruling settles this: §11 S2 and Q8 cover quantity only, R5 is the migration number, D1-D4 are S1 sentences and doors, and "already returned counts as done" is this packet's own decision.
   - Suggested fix: when none is live, take the latest booking that was returned rather than the latest of any state. Trade-off: a pickup meant for a later, cancelled booking could then complete against the earlier return. The review would show who returned it and when, but that is the owner's call; if they prefer the stop, record it as a ruling.

## What I checked and found sound

- **Which booking.** The live booking in the role is unique per owner and slot (`0088:116-117`). At confirm, the booking is re-derived in A's transaction and its id, revision and outcome must equal the review (`runner.ts:631-639`); B is re-read from A's stored link (`:602`).
- **Double return.**
  - Replay of the same key returns A's receipt (T19, test `:361-364`).
  - A second press on the same pickup stops on A's own revision.
  - A return made before the confirm's state read is `stale` (T19c).
  - A return that commits after the state read reaches `booking_apply`, which locks the owner's cursor row (`0126:120`) before it reads the booking, then raises `booking.closed` or `booking.staleRevision` (`0126:215-218`); the runner raises and A rolls back (`runner.ts:665-673`). This is the same serialisation two by-hand Returns get.
  - The already-returned branch calls no engine and attests nothing (`runner.ts:502-508`, `:644`).
- **Unit left out.**
  - The command carries only the booking id and revision (`runner.ts:510-517`), so the engine returns everything out and sets `returned` (`0088:529-534`).
  - The join then requires the booking in `returned` on exactly B with a return row, or the whole move rolls back (`0138:134-143`).
- **Same guards as the by-hand Return.** The step calls the same `platform.booking_apply` with the same command shape as the booking's own executor (`booking-capability-executor.ts:462-466`). The two executor pre-checks (`:468-469`) apply to change-hours and to creating a booking, not to Return.
- **Permission and company.** Return permission is checked on every branch (`runner.ts:642`), by the engine's own predicate (`0138:66-69`). B's company must equal the company A's UPDATE returned (`runner.ts:622-627`).
- **One transaction.** Every refusal raises `LinkedStepRefusalError`; the three catches rethrow anything that is not a `booking.` or `linkedStep.` P0001 (`runner.ts:297-304`). No new catch-all.
- **Migration.**
  - Both replaced definers keep `SECURITY DEFINER`, `search_path = pg_catalog, pg_temp`, their signatures and so their grants.
  - `booking_is_return` is revoked from PUBLIC and called only inside definers.
  - The two constraint names dropped at `:114-115` are the ones PostgreSQL gives the 0132 checks, and existing rows satisfy the new ones.
  - Every lookup stays keyed on the trusted tenant and environment.
- **B's block.** `linked_step_runs_for` filters by the role's outcomes (`0138:181`), so a visit with both a Hand over and a Return step does not list a run twice.
- **Old runtime.** A rung-103 runtime on a 0138 database would read a Return role as Hand over and could complete a pickup as "already handed over" with the unit still out. Rung 106 is the only guard (`document-posting-engines.ts:85-87`); I relied on the rung machinery as S1 did and did not trace its enforcement. The record's "a 103 runtime would refuse it at review" is not accurate after 0138.
- **Imports.** `recordExisting` only imports `confirmed` or `inUse` (`0059:641`), so an imported in-use unit can be returned through the step and there is no imported-returned case.
- **Billing.** T19g is not vacuous: non-empty quote, possession ends at the confirm instant, 60.00 on both sides.

## Controls and tests

- **Expected-red.** All 17 `original` strings (14 S1, 3 S2) occur exactly once at the tip. No new or re-pointed mutant removes a `$n` from a parameterised statement, so none can die on 42P18; the 0138 mutant edits a plpgsql expression. I rely on the record's evidence run at `7ea9d64bd` for the kills themselves.
- **Gaps:**
  - No concurrent Return test (two pickups on one visit, or a by-hand Return racing the step). This is your first priority and is protected by reading only.
  - No Return test of the id/revision compare on the already-returned branch, which makes no engine call. T19c dies on the outcome alone; S1's T3c covers the shared line. A `correctActuals` between review and confirm is the case to add.
  - T19 does not assert `handed_over_at` equals the return time on the `returned` branch; only T19b does, for `alreadyReturned`.
  - `assert.rejects(s.review('AGENT'))` (test `:441`) has no matcher; any error passes.
  - Cross-company link (T15) is still absent, as in S1.
  - No test for defect 1's scenes.

## Wording

- After a `correctActuals` moves a return's time, the review line and both records still show the return row's original `effective_at` (`0138:96-99`, `:134-142`), while the bill uses the corrected time. Hand over has the same shape from S1.
- A step return that loses a race to another return is refused as `refused`, not `stale` (`runner.ts:307-324`); the page re-reviews with no banner (`surface-runtime.ts:3125-3132`).
- "The booking on … was returned, and no return was recorded." (`linked-step-review.ts:65-66`) reads as a contradiction, and I found no way to reach it.
- `handed_over_by` / `handed_over_at` and `mayHandOver` now carry return data; disclosed in Decisions.
