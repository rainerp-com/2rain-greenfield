Verdict: REVISE
eae5f39c5687277c5a1f00e083b15c32c4c4750b

Read with git only; no suite was run. One small function of `pr-narrow-reuse.mjs` was tried by itself on the text of `ci.yml` before and after. One must: the new words of a condition blind a script that reads the old words.

## Must
1. **A red shard 1 is no longer refused by the small run, so a red step can become green without running again.**
   - `shardsWithOwnSteps` in `.github/scripts/pr-narrow-reuse.mjs` finds a shard with steps of its own by a line that is exactly `if: matrix.shard == 1`. This commit writes `if: ${{ !cancelled() && steps.ready.outcome == 'success' && matrix.shard == 1 }}`, and the script was not changed. Tried on both texts: before, it finds shard 1; now it finds nothing.
   - What then happens: a full run is red only at "Check schema drift" or "Run non-C locale determinism probe" of shard 1. The next push changes a record or a test. `lookupNarrow` used to say "cannot be repeated alone" and everything ran. Now it takes `postgres-1` as a plain shard and repeats only its test file, in the selected-tests job. The red step runs nowhere, the small run is green, and `proven-reuse.mjs` accepts that run in the merge queue.
   - How much harm: the same two checks also stand in tests of other shards (`migrations` in 190, `trust-substrate` in 188, `module-runtime` in 275), so a lasting fault is probably red there too. But the order is that nothing may become green that was red, CI-ONCE-4 says "Shard 1 stays full", and a step that is added to a shard later would be lost with nothing beside it.
   - Why no test saw it: the workflow made up in `pr-narrow-reuse.test.ts` still has the old line.
   - Cure: let `shardsWithOwnSteps` know both forms, best from `readSteps` of the shard jobs (a condition that names `matrix.shard == <n>`, and a run that is not `corepack pnpm build`) instead of from the shape of a line. A condition on `matrix.shard` that it cannot read should throw, so that everything runs full.
   - Tests: the made-up workflow gets the new form of the line, and one check reads the real `ci.yml` and asks that shard 1 is refused for "Check schema drift" or the locale probe. It must be red on this commit.

## What holds
- **Red stays red.** No step has `continue-on-error`; a step that failed makes its job fail whatever follows. The roll-up and the gate ask for `success` of each job and read no steps.
- **A stopped run.** `!cancelled()` is false after a cancel and after the job's own time limit, so no suite starts then. If a red job now also runs into its limit, it ends as cancelled and not as failed: the roll-up refuses that too, and `clock-stop.mjs` sees two steps that did not end well, or the "not ok", and says it was red.
- **The machine not ready.** A failed or skipped `ready` or `chromium` gives an outcome that is not `success`: what needs it is skipped and the job is red by the failed step.
- **The conditions of before** (tier, repeat, files, browser) all stand, in brackets where there is an "or".
- **Shard 189:** its suite still waits for a good build. The three shares carry the same text as `postgres`.
- **The new order in shard 1** hides nothing: the drift has a database of its own.
- **`onlySuite` and `ranNothing`** answer as before for `node-suites` and the shards.

## Should, no round needed
- **The new test can miss a hidden suite:**
  - It accepts any words after the first two, so `&& success()` or `&& steps.compiler.outcome == 'success'` passes and hides the suite again. Refuse `success()`, and a `steps.<id>` that is itself a suite.
  - It knows a suite only by `corepack pnpm test:` or `check:`, `run-suite.sh` and `run-quick-node.mjs`. A suite in a `run: |` block, or a check like `lint`, `format` or `node scripts/...` in "Clean install, quality, and build", is not seen. Turning it round is safer: every step after the first suite needs the words, except a short list (keeping evidence, cleanliness).
- **The record** says that the readers of these steps are unchanged in effect; add the script above and its cure.

## For the owner
Nothing: no right, table, login or function; only checks.
