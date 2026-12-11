# COMPILE-PERF-1 — faster isolated Customize compile (no limit raised)

Status: STOP — full run 48713574897 is red only in the repo-wide secret scan (gitleaks: 2 leaks over all branches; main run 48713148620 fails the same job), plus its two dependants (reachability, CI gate); every test job is green. Code already on main via TRAIN-2 (b52d7e13). Needs a repository-level gitleaks fix.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48713574897
Behavioral · lands ahead of feature PRs · no Critical path, no migration, no rung · 90 s wall clock and 1 GB heap unchanged.

**Plain words.** Building the whole rental + repair app in Customize timed out in the sandbox (90 s). The compile now does the same work with less repetition and gives the same bytes; nothing was skipped, split or loosened.

## Profile (where the time went)
Full walkthrough chain (35 patches), one sandbox request compiles every prefix (35 steps, protocol `steps[i] = chain[0..i]`). Local, 4 cores, `--max-old-space-size=1024`, origin/main `1875077f`: 36-42 s per request.
1. **Whole-package canonicalize** (~30%): about 8 full canonicalizations per step (normalize ×2 inside the candidate normalize and the derivation check, the candidate's own, the compiler's decode check, the derivation's two compares), each a recursive string build.
2. **Repeated normalize / schema passes** (~35%): the parse's derivation check re-ran `canonicalAuthoredProjection` (a second normalized-schema parse of a package that had just passed it, then an authored parse that `normalizeApplicationPackage` repeats); validators copied a path array per node (`enforceValueBounds` also spread every string into code points).
3. **Replay re-normalizes the same intermediate package, O(n²)**: `addCalendarResourceRowsRevision` and `declareDocumentGeneration` normalize the whole model when they apply; every later step replays them, so the last steps paid ~400 ms of apply each (25 ms before patch 26).
4. GC under the 1 GB cap ~15% (allocation churn: 1,725 scavenges, 35 mark-compacts; not retention). IPC: the 282 MB answer took 2.0 s; fork + module load 0.66 s.
Not the cause: chain replay is per prefix by protocol (not an extra n²); release lineage does not grow per step (9.1 MB release at step 35, tip 8.5 MB request); `--experimental-transform-types` load is 0.66 s.

## Changes
- `canonicalize`: key-sorted plain copy printed by native `JSON.stringify` when every node is printable; anything else (index-like or `__proto__` key, ill-formed string, unsafe number, hole, non-plain object) takes the original one-pass builder, so output and refusals are identical (a hole still prints empty, as `map`+`join` did).
- `normalize.ts`: canonical text remembered per frozen package (`canonicalizeNormalized`, used by the candidate and the compiler's decode check); byte limits measured with `Buffer.byteLength` instead of encoding; derivation parses the projection once and compares the text normalization already built; a byte-confirmed 8-entry normalize cache keyed by the parsed package's structured-clone bytes (refusals never cached).
- `enforceValueBounds`, `collectMixedNodeVersions`, `dateTimeConsumerRefusal`: one path stack, printed only for a diagnostic; scalars counted only above the UTF-16 limit.
- `equalBytes`: `Buffer.equals`. Worker: an artifact entry equal in every field to an earlier step's is the same object, so the structured clone sends it once.
- Test seam `NORTH_STAR_COMPILE_REFERENCE_PATH=1` (worker env only; the sandbox passes a closed env) switches all of the above that can affect output back to the pre-change composition.

## Timings before/after
| | before | after |
|---|---|---|
| sandbox request, full chain (local) | 36.2 s (41.7 s in an earlier run) | 21.6-23.8 s |
| compile loop / IPC answer / fork+load (local) | 23.3 s after the first two cuts; IPC 2.0 s / 0.66 s | 19.6-21.0 s / 1.4-1.5 s / 0.6 s |
| apply of the 35-patch chain, warm (local) | 412 ms | 126 ms |
| discovery 48 / 49 / 50 (local, alone) | 40.3 / 81.1 / 39.2 s | 23.5 / 48.5 / 22.9 s |
| discovery 48 / 49 / 50 (local, inside `test:unit`) | — | 29.8 / 59.7 / 22.8 s (51: 2.9 s) |
| discovery 48 / 49 / 50 (CI Unit tests) | 90.1 killed / 90.1 killed / 63.7 s (run 48574131861, main + #230) | 52.1 / 109.4 (two compiles) / 30.6 s; 51: 4.4 s (run 48608187791, main) |
| same, after merging main with #230 (CI) | 90.1 killed / 90.1 killed / 63.7 s (as above) | 47.1 / 87.7 (two compiles) / 27.1 s; 51: 3.6 s (run 48654134461) |
| after merging main with #270 (CI; the Return probe now compiles, so 49 is that probe and 50 is billing) | — | 48: 54.0 s; Return probe 56.3 s; billing 101.1 s (two compiles); 51: 4.4 s (run 48713574897) |

## Byte-identity proof
- Full chain, every step: per-step JSON digest of the sandbox answer on origin/main `5fd43e95…` = this branch `5fd43e95…` (same request bytes; the v8 answer digest was equal too before entry sharing, which changes only object identity).
- Committed: discovery subtest 51 compiles the last step of the whole walkthrough again on the reference path and asserts equal release JSON and deep-equal step. Controls: perturbing the reference path's key order → 51 red; altering one released field on the fast path → 51 red.
- `canonicalize` edge cases test passes against both the original and the new implementation; 200,000-value randomized differential: 0 differences.
- `check:app-release`, `check:demo-release`, compiler golden vectors and `report-company-access` (reproduces every release byte) green.

## Cannot prove
- The CI target is met for step 50 (27.1-30.6 s) but not for step 48 (47.1-52.1 s; target well under 45 s): on CI the same compile ran 1.7-2.2× slower than locally, because three unit files run at once. Further cuts need incremental compile work (out of scope here).
- Equality for packages unlike the walkthrough beyond the randomized and edge-case differential of `canonicalize`.

## Gates
- Local: typecheck, eslint, prettier, `check:app-release`, `check:demo-release`, `test:compiler` (only the pinned-Node determinism test red, local Node 22.23.5), `test:unit` (its 7 reds were `git show <old commit>` in a shallow clone; the 5 files re-run green after unshallowing).

## Decisions
- No incremental compiler, no worker threads (a second heap would sidestep the 1 GB cap), no semi-space flag (raises `heap_size_limit`).
- The discovery test gains one subtest at the end; steps 48-50 keep their numbers.


```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"COMPILE-PERF-1","base":"1875077fbd0650afc858230c1a3c4bf10c3f46a6","head":"18f9c3f16455546b23b196190ae41dc2e152318d","changedPaths":["docs/execution/packets/COMPILE-PERF-1.md", "packages/canonical-model/src/canonicalize.ts", "packages/canonical-model/src/date-time-field.ts", "packages/canonical-model/src/index.ts", "packages/canonical-model/src/normalize.ts", "packages/canonical-model/src/schemas.ts", "packages/compiler/src/compiler.ts", "packages/compiler/src/hash.ts", "packages/customization/src/candidate.ts", "packages/customization/src/sandbox-worker.ts", "test/unit/canonical-model/normalization.test.ts", "test/unit/rental-customize-discovery.test.ts"],"symbols":[{"path":"packages/canonical-model/src/normalize.ts","name":"canonicalizeNormalized"},{"path":"packages/canonical-model/src/canonicalize.ts","name":"canonicalTextAndHash"},{"path":"packages/canonical-model/src/canonicalize.ts","name":"COMPILE_REFERENCE_PATH"}]}
```
