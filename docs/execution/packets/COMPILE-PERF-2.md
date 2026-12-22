# COMPILE-PERF-2 — chain compiles do linear replay work, same bytes, no limit raised

Status: Built (merged at 99b5d5276); integrated batch-243 verified at 4754e6419
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50340332397
Branch `packet/COMPILE-PERF-2` from `claude/batch-240` at `3071170a`. No Critical path, no migration, no permission or grant change. 90 s wall clock and 1 GB heap unchanged.

**Today (evidence).** One isolated request compiles every prefix (`sandbox-worker.ts` `compileChain`, steps[i] = chain[0..i]); each prefix replayed every change from the base (`apply.ts` `applyCustomizationPatches`). The service already skips recorded prefixes (`sandbox-step-cache.ts`), but the fab discovery test sent the whole chain at every step (35 requests × up to 35 prefixes) and rental sent the whole chain for each probe.
**Missing.** Replay continuing from the previous prefix; the tests on the incremental path; a work budget; a per-step byte-identity check for every configuration.
**Slice.** A request-scoped chain applier; a lazy canonical copy; discovery steps through the step cache; a step-counter budget; identity checks. **Follow-ups (not built):** element-level reuse of the normalize, normalized parse and derivation passes (57% of a step, below); reuse of unchanged projection families against the parent release.

## Profile (fab complete chain, 35 steps, in-process `--cpu-prof`, base `3071170a`: 23.4 s)
1. Normalized parse of the candidate, incl. the derivation check that re-normalizes its authored projection: 8.8 s (38%; derivation 4.5 s).
2. Compiler (lowering, projection emit, ~4,300 per-construct fingerprints per step): 5.7 s (24%).
3. Normalize of the applied package: 4.5 s (19%).
4. Whole-package canonicalize, 12 per step at 1.2 MB: 4.2 s inside 1-3; garbage collection 2.7 s.
5. Patch replay: 2.2 s (9%), the only cost growing with the square of the chain (step 35: 138 ms, step 1: 10 ms); two document generations dominate.
Test level: fab discovery 380 s, of which 35 whole-chain requests ≈ 360 s.

## Claims
1. A request continues each prefix's replay from the previous one (`createChainApplier`, `apply.ts`) only when the base, origins, change objects, link check, header-read check and every earlier change's replay decision (board check, identity-only) are unchanged; otherwise it replays from the base.
2. Canonical text is unchanged: an already-ordered plain object or ordinary array whose entries come back unchanged is printed as is instead of copied (`sortedPlainCopy`).
3. Every step of all five discovery complete chains gives the same bytes as base (digest of every step's release, diff and rendering).
4. A full chain of 40 changes applies 41 changes, not 860 (budget test, step counter).
5. Fab and rental per-step and probe compiles go through the production step cache; the whole chain still compiles cold in one request.

## Before / after (local, 4 cores, sandbox complete-chain request, mean of 2; digests equal)
| configuration | steps | base s | branch s | test file base → branch s |
|---|---|---|---|---|
| fab-project | 35 | 24.5 | 21.5 | 380 → 118 |
| rental + repair | 37 | 26.4 | 23.3 | 125 → 53 |
| distribution | 24 | 14.6 | 14.2 | 20 → 24 (+ identity subtest) |
| handyman (repair) | 28 | 22.0 | 19.0 | 19 → 25 (+ identity subtest) |
| logistics | 45 | 33.8 | 29.9 | 21 → 28 (+ identity subtest) |

## Controls
- `chain-applier-decision-change` → claim 1 (`compile-chain-work.test.ts`, red `fullReplays: 1`).
- `lazy-canonical-copy-unordered` → claim 2 (`normalization.test.ts`, red on unsorted output).
Both run red and restored: `node test/helpers/expected-red.mjs run --manifest test/evidence/COMPILE-PERF-2.expected-red.json`.

## Gates
- typecheck; eslint and prettier on touched files; `regen-shared --check`; `check-records.sh`.
- unit: compile-chain-work 4/4, normalization (file), customization, -board, -upgrade, -sandbox-step-cache 205/205 (after unshallowing; shallow clone fails 11 on `git show <old commit>`, pre-existing); five discovery files 55/57/74/56/88 pass.
- `compile-app-release --check`, `compile-demo-release --check`, compiler golden-vectors and report-company-access 11/11.
- No PostgreSQL test touched.

## Test it yourself
```
node --import tsx --test test/unit/compile-chain-work.test.ts
node --import tsx --test test/unit/fab-project-discovery.test.ts   # about 2 minutes, was over 6
```
In plain terms: the fabrication walkthrough builds 35 changes; each change now compiles only itself, and the last subtest proves the whole chain compiled in one go gives the same bytes at every step, and the same as the old code path at the last.

## Decisions
- The applier lives for one worker request only; nothing is cached across requests or processes.
- The reference path (`NORTH_STAR_COMPILE_REFERENCE_PATH=1`) also turns off the applier and the lazy copy.
- Discovery per-step compiles use the step cache: the same compile per prefix, recorded once (not a weakened assertion).
- Per-step compile cost is only 10-14% lower; the 2-4× needed for a slow WSL host is the element-level follow-up above.
- The combined 71-type application is not in the repository and was not measured.

## Integration (batch 243)

Integrator changed nothing in this packet at batch 243. Behavioral: it changes canonicalize, schemas and the applier, none on a Critical path.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"COMPILE-PERF-2","base":"3071170a5acda7a1bd0b53bcec4081c6be1a32cc","head":"2c9dd59a1b2ab2234da4b0e208c130e3e4997f0b","changedPaths":["package.json","packages/canonical-model/src/canonicalize.ts","packages/canonical-model/src/schemas.ts","packages/customization/src/apply.ts","packages/customization/src/candidate.ts","packages/customization/src/sandbox-worker.ts","test/architecture/repository-hygiene.test.ts","test/evidence/COMPILE-PERF-2.expected-red.json","test/helpers/compile-step-identity.ts","test/helpers/reachability-producers.ts","test/unit/canonical-model/normalization.test.ts","test/unit/compile-chain-work.test.ts","test/unit/dist-discovery.test.ts","test/unit/fab-project-discovery.test.ts","test/unit/handyman-discovery.test.ts","test/unit/logistics-discovery.test.ts","test/unit/rental-customize-discovery.test.ts"],"symbols":[{"path":"packages/customization/src/apply.ts","name":"createChainApplier"},{"path":"packages/customization/src/apply.ts","name":"ChainApplier"},{"path":"packages/canonical-model/src/canonicalize.ts","name":"canonicalize"}]}
```
