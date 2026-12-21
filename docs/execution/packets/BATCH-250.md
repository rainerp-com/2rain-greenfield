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
