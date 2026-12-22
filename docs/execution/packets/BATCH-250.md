# BATCH-250 — integration batch 250

Status: IN PROGRESS (merges done; gates still running, one red under diagnosis)
CI tier: pending full
Branch `packet/BATCH-250` from `origin/main` `a90d7caec`. Critical: posting (0215), permissions (0216, 0217), the storage materializer (0218). No grant or permission added beyond the four accepted pieces; no workflow dispatched. BATCH-250C joins on top and takes 0219 and up.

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

## Owed while joining
- a. `customize-release-switch` now presses Save in the moved-pointer state: refused, nothing stored. Control `save-refused-while-going-live`. The test showed the page said "Access denied"; it now says "Not saved. A change is still going live. Try again in a minute." (small edits in `staff-field-preview.ts`, `surface-runtime.ts`, `component-registry.ts`).
- b, c, e. 250B's claims state the 52-86 s preparation wait (worker every 1 s, default 30 s); its record says home and the invitation are opened directly; both test headers say stock value is read in the database.
- d. An emptied request list goes quietly (`surface-client.ts`, browser test part 4). Just after sending, before any line shows, it keeps waiting. The section-blocks golden was regenerated: 7 pages, only that script differs.
- f. FIELD-ID-CHOICE-1's record: worst case 1 + k compiles, k up to 98.
- g. The drafting server may finish a draft without its lock if only that lock's connection dies; this is never silent. Follow-ups: the document scanner's pool has no listener; the drafting, contact and identity pools have no test; no control pins the per-connection listener alone.
- h. `remerge-packet.sh` accepts `rainerp-com/2rain-greenfield`; the CI tier check's messages name it and still accept run URLs under all three addresses.

## Open: one unexplained error page
- The first run of `customize-release-switch` got one 500 ("Your app is not available") in 48 openings, while a go-live switched, with the machine at load 8. Six later runs of that test were clean (288 openings, one of them the whole file). A trace was in place for five of them, so the cause is **not found**. It is loud, not silent. The page handler (`app-server.ts`, last catch) logs nothing, which is why: a follow-up should log it.

## Other notes
- `docs/operations/staff-signin.md` points to `packets/BATCH-250C.md`, which arrives only with BATCH-250C.
- Decisions shows "A change to the application" for 250A's new "given by name only" change: 250B's titles do not know that kind. Follow-up.
- STORAGE-RETIRE-2's record had no CI tier line: `pending full` added.

## Gates (sandbox, Node 22.22.2, PostgreSQL 16, tzdata 2026f, Chromium)
- Still running; counts follow in the final commit of this record.

## Not verified
- Full CI, hosted timings and the 179-shard layout's fit. Controls whose file only one piece changed (validated, not run).
- `module-storage-retired-cost-first-party`, `from-blank-sale` and `x30-approval-block` ran at the fourth merge, before the owed fixes; `from-blank-sale` ran green again inside its control.

## Test it yourself
1. `node scripts/regen-shared.mjs --check`: every derived value is current.
2. PostgreSQL as in the brief, `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu`, then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/customize-release-switch.test.ts` (8 min): 2 pass.
3. `node --import tsx --test test/integration/review-request-list-browser.test.ts` (5 s): 1 pass.

## Decisions (one line each)
- Snapshots are compared on a `C.UTF-8` cluster, as in BATCH-249: `en_US.UTF-8` here only swaps the two `attest_booking_approval` overloads.
- The false "Access denied" was fixed rather than filed: a wording fix on a path this batch joins.
- The 500 is reported, and its test keeps its strictness.
