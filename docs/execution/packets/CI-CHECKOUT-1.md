# CI-CHECKOUT-1 — a job of the full run downloads what it needs, not the whole history

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/CI-CHECKOUT-1` from `packet/BATCH-275L` `6d10fcafd`; main `2d971abc5` merged. No product code, no migration, no grant, no limit raised.

## What changes
1. Of 617 database shards, 410 download one commit and nothing else. The other 207, the unit parts and six more jobs then fetch exactly the older commits their tests name (2 to 8 of 41).
2. Nobody keeps that list. `test/helpers/older-commits.ts` walks the files a suite runs, by their imports, and takes every quoted 40-character commit it meets.
3. Each checkout has a download step before it: four tries, pauses of 10, 30 and 60 seconds, each said in the log. The pinned `actions/checkout` then finds the commit there.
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
| `postgres`, `-b`, `-c` (617) | whole | one: 410; one + 2: 172; one + 4 to 8: 35 | derived per shard |
| `browser-rules` | whole | one + 4 named | `customize-inspection` runs an archived reader |
| `browser`, `browser-surfaces`, `browser-customization` | one | one + 2 named | they import the first helper; until now none called it |
| the other database, browser, `performance`, `language-coverage`, `observability`, `reachability`, `ci-gate` | one | one | name no older commit |
| `promote`, `fail-fast` | none | none | no checkout |

## Measured in the sandbox (this repository, 26 December)
| Download | Bytes | Seconds |
|---|---|---|
| whole history, all branches and tags | 241,305,229 | 36.2 |
| one commit | 57,256,360 | 6.5 to 7.2 |
| one commit, then the usual 2 older ones | + 18,536,875 | + 5.9 |
| one commit, then 8 older ones (shard 291) | + 22,893,321 | + 11.0 |

## Gates (this tree unless said)
- Typecheck, eslint and prettier on touched files, `regen-shared --check`, `check:expected-red`: green. `ci-checkout.test.ts`: 6 of 6.
- 17 test files that read the workflows, their scripts or the records, on the last tree: 196 of 197; the one is under Not verified. `regen-shared.test.ts` and `remerge-packet.test.ts` passed before main was merged, `language-conformance-ledger.test.ts` alone after it (24 of 24).
- In a real one-commit checkout from GitHub: the 97 unit, compiler, integration and agent files that name an older commit or call git: 1,491 passed, 2 skipped, 1 failed for want of the docker stand-in and passed with it. `request-runtime-view`, `dispatch-window` and `hosted-card-collection` on PostgreSQL: 38 of 38. `git status` stayed clean.

## Not verified
- No run on GitHub: the download step together with the real `actions/checkout`. That it keeps the directory is read from its source at the pinned commit; the test checks what it asks for (address, no branch, clean).
- The other database shards and all browser jobs in a one-commit checkout, and the time a full run saves.
- `repository-hygiene`, "matrix lock and legacy-process waits", needs `docker ps`; it fails the same on main here. Four "ephemeral PostgreSQL is removed" tests of `dependency-boundaries` need a real Docker; that file was not finished here.

## Decisions
- `broken-build-stop.test.ts` forbids `continue-on-error` in `ci.yml`. It stays: the download goes before the checkout, not after a failed one. That test now also names the new first step of `quality`.
- The download step uses the job's own read-only `github.token`, as `actions/checkout` does by default. No permission changed; the token is not written to disk.
- No expected-red control: this is outside the five areas.

## Filed
- `evidence.yml` and `main-evidence.yml` are unchanged: whole history, and the three tries of `actions/checkout`.
- The walk goes by import, so many of the 172 shards fetch two commits they may never read (6 seconds each).

## Test it yourself
1. `node --import tsx test/helpers/older-commits.ts postgres-291` names eight commits and the files that ask for them; `postgres-14` says 0.
2. In a full run, open any database shard: "Download the commit under test" takes seconds, not half a minute.
