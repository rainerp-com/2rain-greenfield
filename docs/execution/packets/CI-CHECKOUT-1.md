# CI-CHECKOUT-1 — a job of the full run downloads what it needs, not the whole history

Status: BUILT (accepted; full run green)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/52001659488
Branch `packet/CI-CHECKOUT-1` from `packet/BATCH-275L` `6d10fcafd`; main `135f330ca` (batch 276) merged. No product code, no migration, no grant, no limit raised.

## What changes
1. Of 617 database shards, 409 download one commit and nothing else. The other 208, the unit parts and six more jobs then fetch exactly the older commits their tests name (1 to 8 of 43; 46 over all jobs).
2. Nobody keeps that list. `test/helpers/older-commits.ts` walks the files a suite runs, by their imports, and takes every quoted 40-character commit it meets.
3. Each checkout has a download step before it: four tries, pauses of 10, 30 and 60 seconds, each said in the log. It gives the commit a ref (`refs/remotes/origin/ci-commit`), so the pinned `actions/checkout` finds the commit there and its own fetch brings 0 objects.
4. A test that reads a commit the checkout does not hold fails with one sentence that names the commit and the cure (`test/helpers/archived-commit.ts`).

## Job by job (`ci.yml`)
| Job | Before | After | Why |
|---|---|---|---|
| `select` | whole | whole | merge base and `rev-list` (`ci-selection.mjs`, `pr-records-reuse.mjs`) |
| `quality` | whole | whole | `check-record-ci-tier.mjs`, `release-lineage-base.ts`, the patch whitespace check |
| `architecture` | whole | whole | `record-claim-fidelity.ts` reads old commits; `pr-records-reuse.test.ts` clones the checkout |
| `security` (5) | whole | whole | the secret scan reads every commit |
| `unit` (7 parts) | whole | one + 2 or 5 named | `application-before-stock-count-workflow.ts`, `archived-runtime-process.ts` |
| `unit-walkthroughs` | whole | one + 2 named | the first of those two |
| `node-suites` | whole | one + 8 named, and those of the quick selection | `booking-commitments`, `billing-release`, `workflow-admission`, the two helpers |
| `postgres`, `-b`, `-c` (617) | whole | one: 409; one + 1 or 2: 173; one + 4 to 8: 35 | derived per shard |
| `browser-rules` | whole | one + 6 named | `customize-inspection` runs an archived reader, and a helper in a command |
| `browser`, `browser-surfaces`, `browser-customization` | one | one + 2 named | they import the first helper; until now none called it |
| the other database, browser, `performance`, `language-coverage`, `observability`, `reachability`, `ci-gate` | one | one | name no older commit |
| `promote`, `fail-fast` | none | none | no checkout |

## Measured in the sandbox (this repository, 26 December)
| Download | Bytes | Seconds |
|---|---|---|
| whole history, all branches and tags | 241,305,229 | 36.2 |
| one commit | 57,256,360 | 6.5 to 7.2 |
| the action's own fetch after that | 0 objects | 0.4 |
| one commit, then the usual 2 older ones | + 3.1 MiB | + 5 |
| one commit, then 8 older ones (shard 291) | + 7.2 MiB | + 13 |

## Review
Round 1, `5084ff57c`: REVISE (`origin/claude/review-CI-CHECKOUT-1`). Done: two short commit names written in full, with a test; the ref above, with a test that is red without it; the quick selection leaves out `test/architecture/`; the numbers here. Read again at `1dc86f233162253c39dc2636dc9e1d554ac7ade9`: ACCEPT. The two cures below: ACCEPT at `ea650ec22637fc1d39428ab87907d95b2d973000`.

## Gates (round 1 tree unless said)
- Typecheck, eslint and prettier on touched files, `regen-shared --check`, `check:expected-red`: green. `ci-checkout.test.ts`: 8 of 8.
- The 20 test files that read the workflows or their scripts: 259 of 262; the three are under Not verified. Records, preflight, build mode, part pairs: 143 of 143.
- In a real one-commit checkout from GitHub, round 1: `address-connector` (shard 499) and `date-time-field-preceding-and-ceiling` (shard 123) on PostgreSQL, 3 of 3. Before the review: the 97 unit, compiler, integration and agent files that name an older commit or call git: 1,491 passed, 2 skipped, 1 failed for want of the docker stand-in and passed with it. `request-runtime-view`, `dispatch-window` and `hosted-card-collection` on PostgreSQL: 38 of 38. `git status` stayed clean.

## Not verified
- Three tests this sandbox cannot run; each fails the same on main here. `repository-hygiene`: "matrix lock and legacy-process waits" needs `docker ps`. `test-lock-observability`: "the matrix refuses to run when it cannot record its lease" and "the wrapper refuses when it cannot record its own lease" need a user who is not root. Four "ephemeral PostgreSQL is removed" tests of `dependency-boundaries` need a real Docker; that file was not finished here.

## Decisions
- `broken-build-stop.test.ts` forbids `continue-on-error` in `ci.yml`. It stays: the download goes before the checkout, not after a failed one. That test now also names the new first step of `quality`.
- The download step uses the job's own read-only `github.token`, as `actions/checkout` does by default. No permission changed; the token is not written to disk. No expected-red control: this is outside the five areas.

## Filed
- `booking-slot-ui.test.ts` holds a short commit as a label its fixture repeats; git never reads it, so the new test names it as the one exception. `evidence.yml` and `main-evidence.yml` are unchanged: whole history, and the three tries of `actions/checkout`. The walk goes by import, so many of the 173 shards fetch two commits they may never read (5 seconds each).

## Test it yourself
1. `node --import tsx test/helpers/older-commits.ts postgres-291` names eight commits and the files that ask for them; `postgres-14` says 0.
2. In a full run, open any database shard: "Download the commit under test" takes seconds, not half a minute.

## Found by the pull request's own runs
- Run 51997703683: the browser runner could not load `archived-commit.js` from the archived helper; the import is written as `postgres.ts` writes its own.
- Run 51999012266: the finder passed over a helper that a browser test runs in a command as `./test/helpers/...`, so one browser job lacked two commits. Cured, with a test. A deliberately wide search over all 710 suites finds no other such helper.
- Run 52001659488: all jobs green, as many as main has. The download steps together: median 7 s, longest 78 s, beside 34 s and 114 s in main's run 51991688930 (once 232 s); 300 minutes of machine time less for each run. In 4 jobs the first download stood still for a minute and the second try brought the commit; without that they would have been slow or red. No checkout was emptied (eight job logs read).
