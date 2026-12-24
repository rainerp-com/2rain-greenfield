# UNIT-PARTS-1 — The unit suite runs as four parts, because three had grown to their time limit

Status: BUILT (its own full CI must be green before the queue)
CI tier: pending full
Branch `packet/UNIT-PARTS-1` from `packet/BATCH-268` d30c05350. No product code, no migration, no grant. No limit raised, no test changed or taken out.

## Start (exists / missing / slice / follow-ups)
- Exists: CI-SPEED-4, three generated parts of `test:unit:core`, 25 minutes each at most. Packed on 2026-12-20 for 992 s of tests in all.
- Missing: room. The suite has 417 files now. The merge queue's run of BATCH-268 (51611482857) stopped part 1 at 25 minutes with 1,333 tests passed and none failed. In the five full runs before it a part took 16 to 25 minutes.
- Slice: a fourth part, and every file packed again by its measured seconds.
- Follow-ups: `part-pairs-1..6` are 284 to 353 s each, a fifth of the suite; whether they can compile less is its own question.

## What changed
- `reachability-producers.ts`: producer `unit-4`. `package.json`: `test:unit:core:4`, and the three commands that run every part run it too. The `ci.yml` matrix is generated: `part: [1, 2, 3, 4]`.
- `unit-part-seconds.json`: measured again, the mean of GitHub's full runs 51581959615, 51595740387 and 51603553722. The old times named 239 files; the others counted 10 s each, so the parts drifted apart.
- Pins: `repository-hygiene` names the fourth part in both places.
- Four older controls point at the new lists and prove the same: `regen-shared-misordered-unit-list`, `unit-part-file-left-out`, `unit-part-file-doubled`, `unit-part-missing-from-matrix`.

## Times (GitHub, three files at a time)
| | files | test seconds, summed | about |
|---|---|---|---|
| before, each of three | 139 | 3,214 on average | 16 to 25 min with setup |
| after, each of four | 103 to 105 | 2,411 | 13 to 14 min of tests, 15 to 16 with setup |

## Proof that nothing is lost or doubled
The files of `test:unit:core:1..3` before and `1..4` after, counted from `package.json`: 417 and 417, none lost, none added, none twice. `regen-shared --check` is current. GitHub's "Executed-file reachability" proves it again from what really ran.

## Not verified
The real minutes of the four parts: the first full run shows them.

## For the owner
The quick tests had grown until a slow machine could run out of time without any test failing. They run on four machines now instead of three; the time limit is the same and nothing was left out.

## Test it yourself
1. `node scripts/unit-parts.mjs`: four parts of about 2,411 s each.
2. `node scripts/regen-shared.mjs --check`: current.
