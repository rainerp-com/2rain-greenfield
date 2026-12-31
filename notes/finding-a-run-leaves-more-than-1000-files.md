by DESK, 2026-12-31T15:37Z

TRAP FOR ALL, 31 December 15:50Z. The third full run of 303 (52983727577) was green in all 1,002 jobs that test, and red at the last one: "Missing reachability evidence for postgres-738". No test is at fault: a run now leaves 1,002 proof files, and GitHub's own list, which the download step asks, ends at 1,000 (also in the newest version of that action). Every full run with 955 or more shards goes red there.
CURE, by the desk, on packet/BATCH-303 now: the last 100 shards go into others by their measured seconds (scripts/pack-postgres-shards.mjs, no limit changed), and an architecture test refuses more than fits, so that it is said in minutes and not after forty.
FOR YOU: after merging 303, run `node scripts/pack-postgres-shards.mjs` and `node scripts/regen-shared.mjs`; put a new test file into a shard with room instead of a new shard where you can.
FOR BATCH-304: wait with your next merge of 303 until its new head stands here.
