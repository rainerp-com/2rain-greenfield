# COMPILE-PERF-3 — combined application profiled, fewer repeated passes, every step proved; 30 s target missed

Status: Built (merged at c43038f00); integrated batch-244 verified at 4754e6419
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50340332397
Branch `packet/COMPILE-PERF-3` from `origin/packet/COMPILE-PERF-2` at `99b5d527` (accepted, merging as is). No migration, permission, grant, `.github/` or AGENTS.md change. 90 s wall clock and 1 GB heap unchanged.

**Today (evidence).** A cold request compiles every prefix (`sandbox-chain.ts` `compileChain`, moved out of `sandbox-worker.ts` so a profile runs exactly it). The combined application is the rental chain then the distribution chain (63 changes, `test/fixtures/compile-perf/combined-rental-distribution.chain.json`): 71 record types, 431 fields, 218 screens, 370 operations, 321 queries, 421 permissions. A step costs 430 ms at the start of the chain and 850 ms at the end (linear in package size). **Missing:** a whole-pass work budget, every-step identity, linear step-cache keys. **Slice:** remove the repeated work the profile shows without weakening a check; meter and budget the real passes; prove every step. **Not built (follow-up):** element-level incremental normalize, parse and compile (below).

## Profile: combined chain, cold, in process, `node --cpu-prof`, base `99b5d527` (48.0 s sampled; 41.5 s compile)
| # | self s | % | function (file) | # | self s | % | function (file) |
|---|---|---|---|---|---|---|---|
| 1 | 5.64 | 11.7 | garbage collector | 11 | 0.95 | 2.0 | `dateTimeConsumerRefusal` walk (date-time-field) |
| 2 | 4.48 | 9.3 | `canonicalize` / `JSON.stringify` (canonicalize) | 12 | 0.83 | 1.7 | `enforceValueBounds` visit (normalize) |
| 3 | 3.08 | 6.4 | `sortedPlainCopy` (canonicalize) | 13 | 0.71 | 1.5 | `parseObject` (strict-json) |
| 4 | 1.50 | 3.1 | sha256 `update` (0.8 s of 2.3 is the harness digest) | 14 | 0.62 | 1.3 | zod `handleCatchall` |
| 5 | 2.04 | 4.2 | zod generated object parsers | 15 | 0.60 | 1.3 | `TextDecoder.decode` |
| 6 | 1.67 | 3.5 | `structuredClone` (apply 0.83, derivation 0.78) | 16 | 0.58 | 1.2 | `parseString` (strict-json) |
| 7 | 1.61 | 3.4 | zod object `parse` | 17 | 0.55 | 1.2 | zod `runChecks` |
| 8 | 1.15 | 2.4 | `collectMixedNodeVersions` (schemas) | 18 | 0.53 | 1.1 | `parseValue` (strict-json) |
| 9 | 1.12 | 2.3 | zod `run` | 19 | 0.44 | 0.9 | `containsForbiddenShareableIdentity` (compiler) |
| 10 | 1.54 | 3.2 | test harness digest (not compile) | 20 | 0.44 | 0.9 | `TextEncoder.encode` |
By pass (inclusive): normalized parse 15.1 s (derivation check 8.3, strict JSON 2.3, schema 2.1, canonicalize 1.0), compiler 10.6, normalize 8.1, apply 1.7, diff + render 1.4. Meter: about 8 package-sized canonical texts and 5 schema parses per step.

## Claims (what changed)
1. Strict JSON parses by character codes and falls back to the strict parser at anything irregular; scalar-string checks ask `isWellFormed` first (3.2× on 75 MB). Same values, same refusals.
2. The derivation check no longer re-measures its projection: the projection is the package with keys removed, so it is never longer than the measured text (limits compared, not assumed).
3. `copyPlainData` replaces whole-package `structuredClone` (applier keep, derivation projection): the clone's values and shared or cyclic references, the clone itself otherwise.
4. Step-cache keys are running digests per change, and a stored, frozen release is digested once: lookup of 62 recorded steps 0.63 s → 0.02 s. An added change compiles only itself (`compile-perf-combined.test.ts`).
5. `COMPILE_WORK` counts normalizations, derivation checks, uncached parses, compiles and canonicalized characters; the budget test fails one extra whole-package pass per step.
6. Every step of all five discovery chains and of the combined chain, cold in one request, has the reference path's digest (reference compiled in 10-step requests from its own releases).

## Before / after (sandbox `compileInSandbox`, cold whole chain, 4 cores, mean of 2 alternating runs; digests equal)
| configuration | steps | base s | branch s | change |
|---|---|---|---|---|
| combined rental + repair + distribution | 63 | 45.4 | 42.9 | −5% |
| fab-project | 35 | 22.5 | 20.4 | −9% |
| rental + repair | 39 | 26.1 | 24.1 | −8% |
| distribution / handyman / logistics | 24 / 28 / 45 | 14.5 / 19.6 / 30.7 | 14.9 / 19.0 / 31.0 | noise |
| added change to the combined application | 1 | 3.9 | 3.1 | under 5 s |
**Target missed:** cold combined 42.9 s, not under 30 s. What remains is necessary work done once per step: two normalizations (applied package and derivation check), five schema parses, about eight canonical texts, one compile. Getting under 30 s needs reuse across steps at element level (schema parse, normalize and compiler families keyed by element content). That's a redesign of `normalize.ts` and `compiler.ts`, not a cache. Handing the normalizer's own package to the compiler was measured and is not byte-identical: record keys come out in a different order and the compiler's fingerprints read that order.

## Review of COMPILE-PERF-2 → change
1. Own `toJSON` / non-enumerable `toJSON` → `canonicalize` sends such nodes to the builder; tests + control `canonical-own-tojson`. Accessors stay theoretical (packages are JSON, schema or clone output).
2. Aliasing → test: no change object is altered by continued or replayed applies; `copyPlainData` keeps sharing (control `plain-copy-sharing`).
3. Claim stronger than tests → every-step subtest in all five discovery files and the combined test.
4. Budget counted patches only → `COMPILE_WORK` budget; control `budget-counts-repeated-pass`.
5. Not fixed → measured above, stated as missed. 6. No relaxation; the 90 s limit is exercised by one cold request per file, and the combined cold request now runs in a test. 7. Combined application now in the repository and measured.

## Controls (`node test/helpers/expected-red.mjs run --manifest test/evidence/COMPILE-PERF-3.expected-red.json`: 7 red, restored)
`fast-json-duplicate-key`, `fast-json-escaped-string`, `well-formed-precheck`, `plain-copy-sharing`, `canonical-own-tojson`, `budget-counts-repeated-pass`, `step-cache-mutable-parent`. COMPILE-PERF-2's 2 still red. Claim 2 has no mutation control (needs a > 4 MiB package); its lemma is tested on the combined chain.

## Gates
typecheck; eslint + prettier on touched files; `regen-shared --check`; unit: compile-perf-equivalence 4/4, compile-chain-work 7/7, sandbox-step-cache 5/5, compile-perf-combined 5/5, discovery dist 75, handyman 57, logistics 89, fab 56, rental 58 (each with the every-step subtest); `compile-app-release --check` and `compile-demo-release --check` pass (shipped release bytes unchanged); canonical-model unit 101/101; customization, -board, -upgrade, -ai-draft, -two-stage-draft and normalization 239/239; compiler golden-vectors, determinism, report-company-access 13/14: the one failure is `fresh pinned-Node processes`, which expects Node v22.22.2 (the lane has v22.23.5) and fails the same way on base. No PostgreSQL test touched.

## Test it yourself
```
node --import tsx --test test/unit/compile-perf-combined.test.ts   # about 3 minutes
```
In plain terms: the 71-record-type application compiles from nothing in one isolated run (about 43 s here, limit 90 s), every one of its 63 steps matches the reference compiler byte for byte, and adding one more change compiles only that change (about 3 s).

## Decisions
- The combined application is a fixture built from the two discovery chains, not a new walkthrough.
- `COMPILE_WORK` is a module counter read only by tests; nothing decides on it.
- Missing the 30 s target is reported, not worked around: no limit, check or flag changed.

## Integration (batch 244)

Batch-244 integrator: Behavioral: canonicalize, normalize, strict-json, sandbox chain; no Critical path touched. The 30 s target is still missed.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"COMPILE-PERF-3","base":"99b5d527648292d2a4c7ae45dae9226d0b28b090","head":"444c6719bcd5e98d3593a8dada86964b15995890","changedPaths":["package.json","packages/canonical-model/src/canonicalize.ts","packages/canonical-model/src/index.ts","packages/canonical-model/src/normalize.ts","packages/canonical-model/src/strict-json.ts","packages/compiler/src/compiler.ts","packages/customization/src/apply.ts","packages/customization/src/sandbox-chain.ts","packages/customization/src/sandbox-step-cache.ts","packages/customization/src/sandbox-worker.ts","test/architecture/repository-hygiene.test.ts","test/evidence/COMPILE-PERF-3.expected-red.json","test/fixtures/compile-perf/combined-rental-distribution.chain.json","test/helpers/compile-step-identity.ts","test/helpers/reachability-producers.ts","test/unit/canonical-model/compile-perf-equivalence.test.ts","test/unit/compile-chain-work.test.ts","test/unit/compile-perf-combined.test.ts","test/unit/customization-sandbox-step-cache.test.ts","test/unit/dist-discovery.test.ts","test/unit/fab-project-discovery.test.ts","test/unit/handyman-discovery.test.ts","test/unit/logistics-discovery.test.ts","test/unit/rental-customize-discovery.test.ts"],"symbols":[{"path":"packages/customization/src/sandbox-chain.ts","name":"compileChain"},{"path":"packages/canonical-model/src/canonicalize.ts","name":"copyPlainData"},{"path":"packages/canonical-model/src/canonicalize.ts","name":"COMPILE_WORK"},{"path":"packages/canonical-model/src/strict-json.ts","name":"parseStrictJsonWithoutFastPath"},{"path":"packages/customization/src/sandbox-step-cache.ts","name":"compileInSandboxWithStepCache"},{"path":"test/helpers/compile-step-identity.ts","name":"assertEveryStepSameAsReferencePath"}]}
```
