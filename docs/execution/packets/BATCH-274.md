# BATCH-274 — five accepted pieces joined, and their crossings with batches 271 to 273

Status: BUILDING (PLAN-DATES-1 joined; the other pieces are not BUILT yet)
CI tier: pending full
Branch `packet/BATCH-274` from `packet/BATCH-273` `79e378220`, with `d42f5db7b` merged (272 and 273 BUILT). Integrator lane: no new feature.

## Pieces
| Piece | Joined at | Migration, reader | For the owner |
|---|---|---|---|
| PLAN-DATES-1 | `214e32a70` (ACCEPT `b487a96a4`, one sentence after it) | none, surface reader 236 (235 in its lane), shard 554 | The work plan keeps a "not before" day and says what decided each start and how late it is. Two pieces of work can be set to begin together. |

## The general rule: does a compile check become stricter for something that could be live?
PLAN-DATES-1: no. Its refusal (the same link for both choices) needs the new choice.

## Found on the way (both cured on batch 273 too meanwhile; both cures are kept)
- The assistant's short list of changes was 16,576 B of 16,384. Each line repeated the name of its own kind; it does not any more (`drafterKindPurpose`). No limit moved.
- `link-set-later`, the closed list of doors that mint a confirmation: `still-to-come.ts` (TAKEN-LINE-1) was not on it. Read and listed: the person's own Update or Remove of an order line, only when chosen, only for what the page showed. **For the join review: please read that door too.**

## Customer B
Compared as texts with batch 273: only the new choice of a work plan, in the schema and in the words. Offers, prompt, release and the approver's text did not move.

## Gates so far (tree `1e464ebc5` unless named; run again on the last tree)
- PLAN-DATES-1 on PostgreSQL: `plan-dates` 6, `work-plan` 17, `proof2-make-plan` 10: 33/0.
- Types, production build, boundaries, app release, `regen-shared --check`, expected-red validate (7,729 entries in 615 lists): clean.
- Integration 478/0, compiler 239/0. Units: first half 3,237 passed, 3 red, all cured since (the short list, the door, the pairs of held money); the pair suites after it 1,436/0. The second half: 2,795 passed before the time limit, its 64 unfinished files run again 1,217/0 on `094cf1f32`. ESLint, whole tree: 0. `compile-perf-combined` 5/0; `performance-budget` 7/0 (one reading before it was "indeterminate", the sandbox was not idle).
- Architecture 449 passed, 6 red, all the sandbox (no Docker, or root): `matrix pre-lock guard sweeps a planted stale PostgreSQL container`, `matrix pre-lock guard does not touch a concurrent lane container`, `matrix refuses to start when a recent planted container remains after lock acquisition`, `matrix lock and legacy-process waits fail busy at their bounded deadline`, `the matrix refuses to run when it cannot record its lease`, `the wrapper refuses when it cannot record its own lease`. For the orchestrator to run.
