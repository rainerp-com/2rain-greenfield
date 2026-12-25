Verdict: REVISE
dbfd1a188c7ab837163eb9456653066fa618628d

Read only: git and small scripts over the whole diff (base 69b4843379e23dbe9b50f85be16cd097a457c0ca). No test, build or database was run.

## Blocking (one line; everything else is accepted)
**test/evidence/CI-9.expected-red.json:135**, entry `ci9-shard-estimate-table-drift`, names the text `// postgres-suite: postgres-124 (estimate 20 s)` in test/postgres/application-grants.test.ts. The repack made that line `postgres-161 (estimate 20 s)`, so the text occurs 1 time on the base and 0 times here. `pnpm check:expected-red` (ci.yml:301, job `quality`) then refuses with EXPECTED_RED_VICTIM_ABSENT, so `CI gate` cannot turn green on this tree. The record's gates do not list this check.
- Repair: delete the entry and name it in the record (OWNER-RULES-1225 point 2: shard layout is outside the five areas). The test itself stays. Re-pointing the number also works, but only until the next repack: 43b2ee169, f1de0e0fb and 080abe879 already repaired this same entry.
- The BATCH-274 joiner may do it in the join. No second read of this piece is needed; `pnpm check:expected-red` green on the joined, committed tree is the proof.
- Scope: of 7,727 control entries, 36 aim at files this piece changed. This is the only one whose text no longer stands exactly once.

## Checked over the whole diff
1. Test files: 1,030 changed, each only in line 1, each only in the shard number and/or seconds. None added, deleted or renamed. No assertion, timeout, skip or import changed.
2. Coverage: the same 1,070 tagged files before and after (1,031 in general shards, 39 in named suites), each with exactly one valid tag on line 1. Shards 553 -> 581, numbered without a gap. The three matrices (185/184/184 -> 194/194/193) hold every shard exactly once, longest first. package.json, its aggregates and run-matrix.sh name the same 581.
3. ci.yml: identical to the base once the matrix numbers and the build step's shard number are taken out. So job names, `needs` (CI gate: select, promote, reachability), conditions, permissions, timeouts, action pins and secrets are unchanged. The build step moved 212 -> 185 in all three jobs, and 185 holds document-templates, the file that needs the build.
4. Guards: the packing and regen scripts, the limits file and all architecture and unit tests are untouched. The guards against a missing, double or malformed tag and against a shard over its limit stand as before.
5. Estimates: every new one equals max(old estimate, measured, capped at 1,068). 255 raised, none lowered. Packing them again independently gives the same shard for every file.
6. Limits hold: longest file 1,068 s; largest matrix 194 (limit 250); no shard over 480 s (several files) or 1,100 s (one file), steps included. The longest measured file (1,157 s) plus 2 min set-up is about 21 min, under the 30 min job timeout.

## Gain: a simulation, not a CI run
End of the database shards, measured seconds where known, otherwise the estimate:
- 180 jobs, 60 s set-up: 39.4 -> 35.3 min; 75 s: 40.2 -> 36.2 min; 120 s: 42.4 -> 39.2 min.
- 150 jobs, 120 s: 49.2 -> 43.9 min (the record's figures, reproduced).
So "about 41 to 35.6" is plausible at 180 jobs with roughly a minute of set-up. The gain is 3 to 5 min in every case above; the absolute end depends on machines and set-up time.

## For the join of BATCH-274
- ci.yml, package.json and scripts/run-matrix.sh conflict. Do not merge the numbers by hand: take one side, then `pack-postgres-shards.mjs`, then `regen-shared.mjs`, then both with `--check`. The test files merge cleanly with 274 as it stands.
- New files carry old shard numbers (540 to 557) that now belong to other files. The pack resolves that. All 22 new files (274 now, CUSTOMER-TERMS-1, RECORD-FOLLOWS-1, SHOP-RESULT-1A) have a tag with an estimate; a general tag without one is refused.
- Simulated join of those 22: 592 shards in place, 590 with `--repack`. The evidence download check turns red from 602 on, so about 10 shards of room are left after 274.
- Do not feed the brief's raw list again: three files above 1,068 s are refused as too long. Their tags already hold 1,068.
- Any later pack may move application-grants again: one more reason to delete the control.

## Filed
- Split next: whole-shop-rental (1,157 s), whole-shop-appliance (1,132 s), hosted-card-collection (1,104 s); their tags understate them by up to 89 s, as the record says.
- The ci.yml comment still names the older runs as the source of the estimates.
