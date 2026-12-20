# STORAGE-RETIRE-1 — storage staged for a change that never went live no longer blocks other storage changes

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/arpabove/arp/actions/runs/50626026152
Branch `packet/STORAGE-RETIRE-1` from `claude/batch-246b` at `8e8f0bb07`. Tier: Critical (materializer, ADR-0011). No migration, no grant, no new lock. Stops taken: none.

## Start: what exists, what was missing, the slice

- Exists: `prepare` commits a plan's inert DDL (`ADD COLUMN IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS`, ...) with its generation row in one transaction (`module-storage-materializer.ts`, `prepare`). The catalog check expects only the accounted roots: live pointers plus unapproved or in-flight preparations (`0033:376` `module_storage_read_kernel_live_roots`). Anything else is `surplus managed ...` and `CATALOG_DRIFT`.
- Missing: a generation that never got a preparation row, or whose preparation ended, is accounted by nothing. Proven on the base, before any code change (commit `3c2c77f13`, red): after one abandoned field, the next field's prepare fails `surplus managed column`; after an abandoned record type, the next prepare fails on the leftover table's search-key column.
- Built (option a): every verification (prepare, approved attempt, live check) also accounts **retired generations** from their own stored plans. Not built: (b) removal. Follow-ups are listed below.

## Design (three options considered)

1. **Account (built).** Retired = state `PREPARED`/`EXPIRED` (no attempt ran, so only preApprovalInert elements were applied), target no accounted root of its scope, no generation for that target ever entered an attempt (never live), and at least one APPLIED element. Its target comes from the same digest-verified reader as live roots. Its manifest root must equal the generation's recorded root, or the check reports drift. Each object it explains is optional. When present it must equal that plan's shape merged with the accounted roots the way two live roots merge, so a relaxed column or widened enum check is the merged shape and nothing looser. A name an accounted root claims with another shape stays the root's. Preparing over it is refused `INERT_STORAGE_CONFLICT` and the transaction rolls back, so nothing is staged.
2. **Remove (rejected).** It needs `DROP COLUMN/TABLE`, which `assertNonDestructiveStorageStatements` refuses by design. Per the brief, that refusal is not weakened.
3. **Rename into a graveyard (rejected).** The renamed objects would no longer match their stored plan, which breaks rule 4.

## Claims

1. Rule 1, no weaker: an object no stored plan explains is still surplus. A retired object in another shape (retyped) is surplus. Missing live objects, policies and privileges are compared exactly as before. Nothing is matched by name pattern, and the surplus loop still runs over every actual object.
2. Rule 2, nothing ever live is reinterpreted: a target that any generation took into an attempt (`IN_ATTEMPT`, `RECONCILING`, `READY_TO_SWAP`, `SWAPPED`, `FAILED`) is never inert, and nothing is dropped. An inert column is in no live release, so no compiled operation reads or writes it (by construction, not separately tested).
3. Rule 3: the same field proposed again, unchanged, reuses the inert column (`IF NOT EXISTS`) and goes live through the approved attempt. The same record types proposed with fewer fields go live over the leftover tables. **Same label, another type: not met.** The field ID, and so the column name, is the label's slug. The prepare refuses `INERT_STORAGE_CONFLICT` with "give the new field ... another label", nothing is staged, and the next change goes through. A new name needs an optional field ID on `addField`, which is a canonical patch-schema change: owner ruling 1 below.
4. Rule 4: shapes come only from `loadVerifiedReleaseStorage` of the recorded target, bound to its recorded manifest root, never from the catalog.
5. Rule 5: accounting is reads inside the transactions that already hold the one storage advisory lock (`beginLocked`). No lock was added, and the order is unchanged. Tested: three prepares, a retry and a live check at once beside a leftover, then a go-live through the attempt.
6. Rule 6, cost: one load and merge per distinct retired target, linear. Measured on the sandbox: `verifyLiveCatalog` 45-55 ms with none, 330-411 ms with 100 abandoned changes (three runs).
7. Rule 7: databases that already hold leftovers heal with no DBA, because the accounting is computed from rows that exist today. The test stages each leftover with the old path before the next change.
8. Rule 8: ADR-0011 is amended under "Accounted additive closure and provenance" (former line 301).

## Gates (sandbox PostgreSQL 16, Node 22.23.5; the 22.22.2 pin was not installed here, but no digest test was touched)

- typecheck (tsc, 5120 MB) exit 0. eslint and prettier clean on the touched files. `regen-shared --check` current. `expected-red validate` OK (4354 entries, 384 manifests). test-reachability 23/23 (postgres-135 holds the new file). Record-claim fidelity reports no finding for this record. The CI-tier half of `check-records.sh` cannot run in this shallow clone (a historical parent is absent).
- New: `module-storage-retired-generation` 4/4 (fields with rules 1, 2, 4 and the collision; record type; concurrency; cost).
- Touched module: `module-storage-transition` 23/25, with the same single subtest failing on the base at `8e8f0bb07` (`SchemaDriftError`: the local PostgreSQL 16 against the CI snapshot). With only that snapshot assertion bypassed locally (not committed): 25/25, including "live-set reconciliation rejects altered, surplus, unknown, and destructive objects". `list-search-key` 5/5. `staff-field-preview` 5/5 (a real staged field, a cut after staging, and a passkey-approved activation through the approved attempt). `date-time-field-window-index` 0/1. The same assertion fails on the base: an America/Vancouver wall time is an hour off at line 268 under the sandbox's time-zone data. Its storage steps run before line 268.
- Controls: `STORAGE-RETIRE-1.expected-red.json`, 4/4 red and restored: `retired-inert-shape-exact` (rule 1), `retired-never-was-live` (rule 2), `retired-stored-plan-root` (rule 4), `retired-collision-never-accepted` (a release prepared over an inert column of another type).

## Not verified

Full CI. The Customize and staff paths end to end (STAFF-APPROVAL-MERGE-1 is not on this base). The base's Customize guard "An interrupted review needs recovery" (`customization-service.ts`, asserted in `staff-field-preview`) still refuses submissions while an orphan stays `PREPARED`. That packet's retire step moves the orphan to `EXPIRED`, after which the guard no longer fires and this accounting applies. Generations that entered an attempt and then failed are left as they were (they may have tightened live tables). `verifyLiveCatalog` keeps its unlocked READ COMMITTED read, as before, so a prepare committing in between can give a transient, fail-closed drift.

## Follow-ups

1. Narrow that Customize guard to the same candidate once STAFF-APPROVAL-MERGE-1 lands (customization-service is that topic's file).
2. Rule 3b: an explicit field ID (or record-type ID) on the patch when the label's slug collides with an inert object of another shape (owner ruling 1).
3. Re-proposing a record type with more fields than the abandoned one: `CREATE TABLE IF NOT EXISTS` skips, the prepare reports the missing column and rolls back (fail closed, nothing staged). A convergent create would close it.

## Owner rulings

1. Same label, another type: (a) keep the plain refusal ("another label"), or (b) add an optional ID to `addField` and the record-type patch so Customize can pick a fresh name, which changes the canonical patch schema. Recommended: (b), in its own packet.

## Test it yourself

`PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/module-storage-retired-generation.test.ts` (about 30 s). A field is staged and abandoned, and a second one is left half-done. A different field still goes live through the approved attempt. The first field proposed again reuses its column. A hand-added or retyped column is still refused. Proposing "Amount" as text over the abandoned numeric "Amount" is refused with a plain sentence, and the next change still goes through. The record-type, concurrency and 100-abandoned-change cost lines print in the same run.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"STORAGE-RETIRE-1","base":"8e8f0bb07022d03241095d56b0afeed47feb390b","head":"c2254785b8c190a2b88c484b69e251377526a546","changedPaths":["docs/decisions/ADR-0011-compiled-module-storage-transitions.md","packages/postgres-provider/src/module-storage-materializer.ts","test/evidence/STORAGE-RETIRE-1.expected-red.json","test/postgres/module-storage-retired-generation.test.ts"],"symbols":[]}
```
