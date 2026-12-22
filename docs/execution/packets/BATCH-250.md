# BATCH-250 — integration batch 250

Status: BUILT (full CI green on `fd8e749ff`; the pull request's own run on this head lands it)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50924081973
Branch `packet/BATCH-250`, landed by `packet/BATCH-250L` (its tip plus the last fixes and records), from `origin/main` `a90d7caec`. Critical: posting (0215), permissions (0216, 0217), the storage materializer (0218). No grant or permission added beyond the four accepted pieces; no workflow dispatched. BATCH-250C joins on top and takes 0219 and up.

## Merges (one merge commit each; every tip was the one the brief names)
1. BATCH-250A `5100b86f2` -> `db2121073`. Migrations 0215, 0216, 0217 kept.
2. BATCH-250B `7a754fc1c` -> `aa245a67f`. No migration.
3. FIELD-ID-CHOICE-1 `aa2f41a42` -> `e7b60be89`. It carries STORAGE-RETIRE-2; its migration 0215 is now `0218_storage_ever_active_releases` (`renumber-migrations`; five controls, STORAGE-RETIRE-2's record and one bare number re-pointed).
4. TIME-ZONE-DATA-1 `fe6f7e6af` -> `4c6788352`. No migration.

## Both sides changed the same behaviour: resolved by meaning
- `#draft` (`customization-service.ts`; 250A and FIELD-ID-CHOICE-1): the check of permissions an unmark opens compares the live release with the change **after** its label keys are chosen, so it reads what is recorded.
- `staff-main.ts` (main and TIME-ZONE-DATA-1): the contact and identity pools keep the client-error listener and the zone check. The review's count of 13 `await databaseSetting(` is wrong: the packet's 11 already held these two. The merged file has 11, and no database URL is read by plain `setting(`.
- `semantic-operation-gateway.ts` (main's 249G and 250A; clean by text, checked): 250A's read-back permission check uses 249G's one decision read before the door and reads live after it.
- `pilot-composition-root.ts`: both imports; the zone check stays before the first pool. `message-catalog.spec.ts`: both entries.
- List files (ci.yml, package.json, run-matrix.sh, producers, hygiene, CLASSIFIED): ours, then `pack-postgres-shards` and `regen-shared`; 171-173 were claimed by several lanes: 179 shards. CLASSIFIED 1502.

## Added after the merges
- Save pressed while a change is going live is refused in its own sentence, nothing recorded (`customize-release-switch.test.ts`, control `save-refused-while-going-live`). An emptied request list no longer blames the server. 250B's and FIELD-ID-CHOICE-1's owed wording. The current repository is rainerp-com/2rain-greenfield; run links of all three addresses are still accepted.
- `fd8e749ff`: STORAGE-RETIRE-2's first-party cost test runs on the shared 1 GB test volume (it used 292 MB of 256 MB on the joined tree; no bound changed). `reservation-live-read` takes the read away after its orders exist, because a write now needs its read (LABOUR-COST-1, owner ruling 4).
- After the join review: `lcr4-mark-covers-type` and `lcr4-born-marked` declare every test they break (250A added two); a code comment and `staff-signin.md` corrected.

## Goal count
Purchase and sale, each built and run by clicking from a blank company, passed on GitHub in one wholly green full run ([50924081973](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50924081973), 215 jobs, shards 177 and 172; second approver 179): **2 of 2**, in the words and with the limits of BATCH-250B's two claims.

## Gates
- Full CI on `fd8e749ff`: 215 succeeded, 2 skipped, 0 failed. The first run (50916641064, `684cb5e83`) had two real reds, both fixed in `fd8e749ff`.
- Controls new or changed against main, on GitHub at `fd8e749ff`: 141. In run [50929261533](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50929261533) 53 passed; it was started from main's workflow, which lacks the zone data, so the other 88 run again from this branch's workflow in [50931684673](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50931684673). Their result is stated on the pull request before it is queued. The two `lcr4` controls named above fail there (undeclared extra kills) and pass on this head (laptop).
- Lane sandbox: every PostgreSQL file the four pieces touch green at least once; architecture without PostgreSQL 309/309, with it 60 of 64 (the four `docker ps` and lock tests fail the same on main there).
- Join review (independent, Opus 5.6): ACCEPT.

## Known, not fixed here
- One page answered "Your app is not available" once in 48 openings of Customize across two go-lives, on a loaded sandbox; five later runs and GitHub were clean. Likely, not proven: a page is retried once when permissions change while it loads, and a second change refuses it. That code is unchanged from main; nothing is written, and a reload fixes it. The reason was not logged.
- The drafting server may finish a draft without its lock if only that lock's database connection dies (batch 249 review G1); it never does so silently.
- Follow-ups: log the reason behind that page and say "being updated, reload"; keep the request list when reading it fails (today one failed read removes it until a reload); Save, Send for review, Roles and Refund say "Access denied" when a go-live holds the release lock over 10 s; the document scanner's pool has no error listener; the drafting, contact and identity pools have no test of theirs; no control pins the per-connection listener alone; shorten the 52-86 s after "Send for review".

## Not verified
The four pieces' "Not verified" sections still hold. The demos still run the old database image and were not touched.
