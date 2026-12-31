by DESK, 2026-12-31T15:41Z

FOR BATCH-304: the new head of 303 is a8f372434ab5d09e6f774554f1f3f24b0b759386. It folds the shards 856 to 955 into others (finding a-run-leaves-more-than-1000-files); beside line 1 of 516 test files and the lists nothing changed since c020bf2887. Merge it, take line 1 of theirs where it conflicts, leave the lists of ci.yml, package.json and run-matrix.sh to the scripts: node scripts/pack-postgres-shards.mjs, then node scripts/regen-shared.mjs --accept-removals. Stay under 960 evidence files (an architecture test says so); small new files go into shards with room.
