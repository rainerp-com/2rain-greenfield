# CI-QUALITY-SPLIT — Critical review (Mythos, read-only)

**FIX** — one test-only defect; nothing is skippable or ungated at this commit, but the PR silently drops the architecture pin that kept `quality` in the roll-up.

## Defect

1. **`test/architecture/test-reachability.test.ts:982-986` no longer pins `quality` in the roll-up `needs`.**
   - The loop asserts `- <ciJob>` only for jobs named by a producer; only `security` is asserted by name (line 996).
   - On main, `quality` was a producer `ciJob`. This PR moves every producer off it, so the assert no longer covers it, and `language-coverage` was never a producer.
   - Scenario: a later edit removes `- quality` (or `- language-coverage`) from `ci.yml:1501-1504`, its row in `.github/scripts/check-ci-results.mjs:17-20`, and the fixture line at `test-reachability.test.ts:1016-1017`. Architecture stays green and format, lint, typecheck, expected-red, release freshness and the whitespace gate stop gating. On main the same edit fails line 985.
   - Fix: assert `- quality` and `- language-coverage` by name beside line 996, and add refused rows for `unit`, `node-suites` and `language-coverage` = `skipped` at lines 997-1006.
   - Same gap at `test/architecture/main-push.test.ts:96`: the "does not depend on tier" loop lists `security, quality, architecture` but not `unit` or `node-suites`.

## What holds

- **Suites:** every step of the old `quality` job lives in exactly one of `quality`, `unit`, `node-suites` or `language-coverage`, with the same tier conditions. `test:unit` and `test:compiler` still run on quick; integration, agent and language coverage remain full-only.
- **Required conclusions:** the roll-up `needs` lists all three new jobs. `check-ci-results.mjs` requires `unit` and `node-suites` = success on both tiers, and `language-coverage` = success on full, skipped on quick. A missing or unclassified job throws.
- **Gate path:** `ci-gate.mjs` is unchanged and names no jobs; it gates through the roll-up. Branch rules require only "CI gate", so the `merge_group` and `pull_request` paths are unaffected.
- **Evidence:** `unit` and `node-suites` begin a run and upload with `if-no-files-found: error`. The roll-up downloaded 85 artifacts and passed 445/445 files across 88 producers. A producer with no evidence fails at `reachability-evidence.ts:89`.
- **Language coverage:** the split job printed the same result as a pre-split full run (47987276863): 0 receipts, partition 107 = 0 + 105 + 2. Both receipt artifacts were empty, so none were uploaded; that matches the baseline.
- **Fail-fast:** `ci.yml:496-497` covers all five jobs. It waits for `unit` plus `language-coverage`, about 15 min, against about 24 min for the old `quality` job.
- **Other consumers:** `evidence.yml`, `main-evidence.yml`, `analysis-fixture.yml`, `AGENTS.md`, `preflight.mjs` and `check-record-ci-tier.mjs` on the branch have no reference to the old job id or artifact name. `run-matrix.sh` is untouched and still runs the same commands.
- **Tests:** the diff only adds asserts; the producer-wiring test (lines 483-529) pins each moved producer's command, evidence path and begin step inside its new job.

## Timeouts

None raised. Measured on the two full runs on the branch (47989485248 / 47992767736):

| Job | Measured | Cap |
| --- | --- | --- |
| Unit tests | 14.0 / 15.6 min | 25 |
| Compiler, integration, agent | 4.9 / 5.0 min | 25 |
| quality | 3.0 / 2.4 min | 25 (35 on quick, unchanged) |
| Language coverage | 0.6 / 0.5 min | 15 |

Unit has about 1.6x headroom on the slower run; the record cites only the 14.0 figure. The removed CI-7 comment sized the old cap at 1.9x normal, and a runner that slow would put Unit at about 27–30 min, so the timeout can recur there.

## Not blocking

- **Quick tier never ran in the new shape.** Both runs were full; the quick dispatch (47989421007) promoted. The quick branches of `node-suites` (selected node tests, Chromium, selected specs) are verified by reading only. A break would fail closed, but would first show on a main push.
- **`language-coverage` input is timing-dependent.** `ci.yml:434` downloads every finished `reachability-*` artifact (72 here), a superset of the old job's input. It has no effect at 0 receipts; narrowing the pattern to the unit and node-suites artifacts restores the old input.
- **No cleanliness step in `language-coverage`.** The check used to run before the clean-tree gate.
- **Stale wording.** The fail-fast job name and SPEED-2 comment (`ci.yml:489-498`) still say "quality or architecture".

## Review limits

- The `...` diff form was blocked here, so I read the two commits via `git log -p origin/main..branch` and files via `git show`.
- Run 47989485248 tested c6e8dbaf. The PR head is c32b735, which adds only the record.
- Main is one merge (#215) ahead of the merge base; that merge does not touch CI files.
