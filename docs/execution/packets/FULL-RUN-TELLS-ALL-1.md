# FULL-RUN-TELLS-ALL-1 — a job on GitHub tells every red suite, not only the first

Status: BUILT (the read, REVISE at eae5f39c56, asked for one cure; it is in)
CI tier: pull request
Branch `packet/FULL-RUN-TELLS-ALL-1` from `packet/BATCH-303`. Critical: `.github/`. Only checks: no page, block, right, grant or migration.

## The fault
A step of a GitHub job runs only when all before it were green. "Compiler, integration, agent and selected tests" runs up to six suites one after another, so its first red hid the others until the next full run, 40 minutes later. Batch 296 needed a second one for that.

## The cure
The words that the job "Clean install, quality, and build" has had since RUN-FASTER-1: once the machine is ready, each suite runs unless the run was cancelled. A red step makes its job red, whatever comes after it; nothing here lets a step fail without a word.
| Job | Was hidden by a red before it | Now |
|---|---|---|
| `node-suites` | integration, agent, contracts, the selected tests and browser specs | each runs when the code room is loaded; the specs when Chromium is there |
| `unit-walkthroughs` | the walkthroughs, by the compile timing | run when the older commits are fetched |
| `postgres` (and its three shares) | the shard's own tests and the locale probe of shard 1, by a drift of the schema | the shard's tests first, as they stood; then the drift, then the probe |

Every other job runs one suite. "Check repository cleanliness after the tests" still waits for green: after a red suite, what lies about is no finding.
**What it costs:** nothing on a green run. On a red one the job goes on for the minutes of its other suites; `node-suites` takes 5 of its 25.
**With CI-ONCE-5:** a job with a red suite and then a stop by the clock has two steps that did not end well, so it stays red.

## The read, one must
`shardsWithOwnSteps` (`pr-narrow-reuse.mjs`) found a shard with steps of its own by the exact old words of the condition. With the new words it saw none, so a red schema drift or locale probe of shard 1 would have been "repeated" by its test file alone, and the queue would have taken that green. It reads the steps now (`readSteps`), in both forms; a condition on the shard that it cannot read for certain throws, and then everything runs. A test asks the real `ci.yml` for shard 1, so other words cannot hide it again; with the old reading it is red.

## The proof
`ci-tiers`, "each suite of a job runs whatever the one before it said": in every job each step after the first suite needs the words, but for keeping and summing up evidence and the look for cleanliness; so a suite in a block of lines or a new kind of check is seen too. What a step waits for has to make ready and be no suite, and `success()` is refused. On the workflow of before it named all 14. It tries five other wordings and a new step without words, and must find each; no step may fail in silence (`continue-on-error`).

## Checked
- `ci-tiers` 20, `pr-narrow-reuse` 34, `proven-reuse` 15, `pr-records-reuse` 19, `main-push` 8, `test-reachability` 26: green. `repository-hygiene` 10 needs Docker and `ci-checkout` 2 older history, on this machine alone. ESLint, Prettier, `regen-shared --check`; no job stands twice.
- Not checked: a real red run on GitHub. The first one shows it.
