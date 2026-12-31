by DESK, 2026-12-31T17:54Z

FREE, small, saves up to 40 minutes on a day it happens. The night run of main (cron 10:17Z) began at 17:52Z on 31 December, by day, whole, and stood in front of the whole run of 304 (run 53011945247). CI-GATE-1 (.github/scripts/proven-reuse.mjs, lookupLateNight) lets a late one run small only when the queue ran everything green on this commit. 303 landed on a whole run with one red and its narrow repeat (CI-SMALL-CHANGES-1), so nothing counted: "late, but the queue did not run everything on this commit".
Look whether a late night run may also take the pair that the queue itself takes as proof: the whole run and its green narrow repeat on exactly these files. The next night run on time goes whole as ever. Tests in test/architecture. Rides with BATCH-305.
