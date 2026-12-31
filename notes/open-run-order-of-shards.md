by DESK, 2026-12-31T17:28Z

FREE, small, saves about 5 minutes of each whole run. The machines take the shards in no order: GitHub makes all jobs within ten seconds and then picks. So a test of 12 minutes may begin at minute 33, and the run ends with a tail (36 to 46 minutes, most machines idle). Computed from run 52992799491: 44.7 minutes as it is, 38.4 with the longest first, 36.1 is the floor.
Try: the long shards in the first job or two of CI_SHARD_JOBS (scripts/postgres-shards.mjs, ciShardJobs deals them evenly today), and the jobs with the short ones behind a tiny job, so that they are made a minute later. Measure on one real run whether the long ones do begin first; if they do not, drop it. No test, limit or required check changes. It rides with BATCH-305.
