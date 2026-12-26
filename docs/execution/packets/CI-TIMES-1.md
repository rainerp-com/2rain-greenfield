# CI-TIMES-1 — the real times of the database tests

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51891070960

- Today: each PostgreSQL test file carries its estimate and shard on line 1
  (`scripts/pack-postgres-shards.mjs`); ci.yml starts the longest estimate first.
- Missing: many estimates were far under the measured time, so a long shard started late.
- Done: the brief's measured seconds (two green full runs of 25 December) went to
  `pack-postgres-shards.mjs --repack`, then `regen-shared.mjs`. Only line 1 of test files and
  generated lists changed (ci.yml: the matrices and the build step's shard, 212 -> 185).
  No test, limit, timeout, machine count or hand-written workflow line changed.

## Result
Shards 553 -> 581 (three matrices at this base: 194/194/193, limit 250 each).
Simulated end, 150 machines, 2 min set-up, measured seconds: **49.3 -> 43.9 min** (102.4
machine-hours cannot end under 41; the brief's "about 35" is not reached on this tree).
Ten longest shards (number = place in the start order; all start at minute 0), new estimate:
1 hosted-card-collection 1068 (measured 1104), 2 whole-shop-appliance 1068 (1132),
3 whole-shop-rental 1068 (1157), 4 owner-clicks-finish 1054, 5 signature-slot-consent-floor 1027,
6 workflow-condition 993, 7 owner-clicks-part-purchase 956, 8 staff-refund-draft 940,
9 starter-install 894, 10 owner-clicks-distribution 886.
Old shard 477 (470 s estimated, 1034 s measured, place 462, start minute 30) is apart:
starting-values-withheld alone (place 82), role-choices-role with catalog-runtime (place 411).

## Over the ceiling, named
The limits are unchanged. A file alone may be tagged at most 1068 s (1100 minus shard 1's 32 s),
so these three are tagged 1068: whole-shop-rental 1157, whole-shop-appliance 1132,
hosted-card-collection 1104. They should be split (`scripts/split-test-file.mjs`): follow-up.

## Why --repack, and the headroom
Keeping files in place gave 602 shards (45.8 min). At 602 one evidence download holds 33 files
and `test-reachability` "CI assigns each executed-file artifact to one bounded download" fails
(limit 32). Repacked: 581, it passes. **From shard 602 on it fails again: 20 shards of headroom.**

## Gates (sandbox, Node 22.22.2)
`pack-postgres-shards --check` and `regen-shared --check` current; prettier and eslint clean on
changed files. The 21 unit and architecture files that read shards, tags, ci.yml or
reachability: 296 tests, 290 pass, 6 fail, the same 6 by name on base 69b484337 (the sandbox
runs as root without Docker). Not verified here, for the orchestrator to run:
- ADR-0011 enumeration discovers unclassified tables in known and new schemas
- each derived container-bearing entry point takes the exclusive lease
- matrix lock and legacy-process waits fail busy at their bounded deadline
- the matrix downgrades only after its last container-bearing suite
- the matrix refuses to run when it cannot record its lease
- the wrapper refuses when it cannot record its own lease
No PostgreSQL file was run (only tag lines changed). No control. No typecheck (comments only).
The simulation is not a CI run. ci.yml changed by the generator: independent review follows.

## Test it yourself
Run `node scripts/pack-postgres-shards.mjs --check`: it says 581 shards and moves nothing.
After the next full run, the last database job should start early, not near minute 30.
