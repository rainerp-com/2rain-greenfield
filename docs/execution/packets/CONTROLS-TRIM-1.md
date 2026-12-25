# CONTROLS-TRIM-1 — fewer break-it-on-purpose checks to look after, and rules that say what is done

Status: BUILT
CI tier: pending full

Owner, 2026-12-25: "do both", to trimming the expected-red controls and correcting the agent rules. It relaxes the ruling of 2026-12-08 that controls are never weakened, only as listed here. It contains `packet/DOCTRINE-TRIM-1` (PR 353) whole. No product code, migration, grant or wider token.

## Claims
1. New controls are written only for money, stock and bookings, permissions, company separation and signing (`AGENTS.md` §5).
2. Another test whose own body fails under a mutation is named in the log (`MUTATION_ALSO_RED`) and no longer refuses the entry. A sibling that broke in a hook, was cancelled or vanished still does, and so do a survivor, a wrong reason and a declared test that keeps passing.
3. `main-evidence.yml` runs one slice of all controls a night instead of the changed ones after every merge. Consecutive run numbers cover every control.
4. No control, test, limit or budget was removed. A control outside the five areas is deleted only when it next stops fitting the code.
5. The rules say what is done: review before the merge for risky work, the orchestrator queues green reviewed work, no model is named, the ledger and the review log are closed.

## Decisions
- **Nightly slice, not a weekly full run:** 7,250 controls at 6.6 minutes (mean of 519 jobs), 16 at once, are about 50 hours. A slice is about 3.5 hours.
- **No mass deletion:** which of the 7,250 stand outside the five areas cannot be read from their paths.
- **PR 353 updated for later rulings:** the orchestrator queues, not the owner (2026-12-23); posting or sending without a person's yes waits for the owner.

## Controls
None. The judge is held by its own self-test: new E3 (named, not refused), beside the unchanged H4 (a hook failure is refused).

## Gates
Green on the laptop at 4ff87297b: the judge's self-test (39 controls), eslint on the changed code, `check-records.sh`, `regen-shared --check`, and the evidence-on-demand, main-push, ci-tiers, ux-grammar, observability, ci-main-push and pr-records-reuse tests.
Not finished, tests paused by the owner on 2026-12-25:
- Full typecheck: stopped at 500 seconds on a laptop short of memory; no result.
- `zone-data-guard`: 8 red because `ICU_TIMEZONE_FILES_DIR` was not set for the run; to be run again with it.
- `repository-hygiene`: 1 red, it refuses to start beside another session's `north-star-*` container; to be run again without one.
- `preflight`: 1 red (coverage digest; its child ended without an exit code). Probably load, not confirmed. `record-claim-fidelity` and `surface-runtime-seam` never ran.
- No full CI and no review yet. `.github/` changes, so an independent review is owed.

## Test it yourself
1. `bash scripts/check-expected-red.sh --self-test` ends with `OK`.
2. `node scripts/expected-red-on-demand.mjs select --slice 1 --summary /dev/stdout | head -3` names slice 2 and how many there are.
3. After the merge: Actions, "Main expected-red controls", Run workflow.

## Filed
- When controls are added or removed the slices shift, so a control can wait longer than one round, or come twice.
- The local `post-merge` hook still warns about the review log; it lives in `.git/hooks`, not here.
