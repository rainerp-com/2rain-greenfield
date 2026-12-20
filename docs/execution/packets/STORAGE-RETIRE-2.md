# STORAGE-RETIRE-2 — a change that was refused can be revised and go live

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
Branch `packet/STORAGE-RETIRE-2` (from STORAGE-RETIRE-1 `dbb09d3b3`; merged BATCH-248B `3f1ca0002` and BATCH-247 `5ff507414`). Tier: Critical (materializer, ADR-0011, migration `0210_storage_ever_active_releases.sql`, provisional; schema snapshot regenerated in lane). Grants: one EXECUTE on the history reader (unchanged since the first round); no other grant added or widened. Stops: none.

## Start (first round, kept short)

- Exists: retired generations are accounted from their own plans (STORAGE-RETIRE-1). Reproduced red first (`90b33118b`): option "On hold" refused then "Paused" (`ENUM_DOMAIN_NARROWING_REJECTED`); a record type re-proposed (`CATALOG_DRIFT`); same label, other type (`INERT_STORAGE_CONFLICT`).
- Built: union widening accepted exactly; convergence of a never-live empty table; plain refusals; activation history (L6); cache and touched-table accounting (M2); ADR text and a docgen hole (M3); distinct kill strings (L5). Left: the same label with another type (FIELD-ID-CHOICE below); failed attempts are named, not accounted.

## Claims (as now built)

1. Choice options: a widening writes the union of the live check and the target; the check accepts exactly that union. Abandoned options come only from settled plans (every generation EXPIRED) and never from an option a root or an unsettled plan admits. The application is the guard: after Paused is live, On hold written through the gateway is refused by the interpreter (`MODULE_ENUM_VALUE_INVALID`).
2. Record types: a staged table converges only over settled plans, while no root claims it, no column changed type, and its heap never held a row, read once by the planner and again under ACCESS EXCLUSIVE (the transaction's lock timeout) before any ALTER. Columns are added, requiredness follows the target (SET and DROP NOT NULL on kept fields are tested), leftovers become optional, the search key is rebuilt (its generated column is dropped and added: no data, but it counts toward PostgreSQL's 1600 columns). Nothing that holds data is dropped or retyped.
3. A staff preparation that can never go live is no live root (reader clause, 0210): no approval, its generation EXPIRED and past its own recorded expiry or its staff review withdrawn/lapsed, and no activation ever swapped it in. Approved, pending and in-flight preparations stay roots. The preparation row has no expiry column; its generation's `expires_at` (23 h, the review window) is the recorded expiry, and the withdrawal/lapse are the staff request's own status.
4. The worker expires a spent review's generation only inside `platform.staff_review_generation_released`, after locking the request rows (as the approval claim trigger and a withdrawal do) and reading in the next statement that no approval holds them. So an approval and a lapse never both commit.
5. Failed attempts stay named, not accounted (unchanged). Every remaining refusal says what to do; the staff screen shows a fixed sentence with the next step and nothing of another company.

## Review items -> what changed

- F1: `loadRetiredStorage` returns `settled` (every generation EXPIRED); only those are converged over or give abandoned options; a table an unsettled plan names refuses "another change to this record type is still being prepared for review". `convergeInertTable` locks ACCESS EXCLUSIVE and re-reads emptiness (`heapNeverHeldRow`). The retired-only NOT NULL relaxation is accepted only on settled-only tables. Test: two companies, B staged and unrecorded, A refused, B goes live and saves. Control `never-converge-over-unsettled`; `converge-only-empty-tables` now mutates the one emptiness helper (both reads).
- F2: reproduced through the staff worker on the merged tree before the fix: choice field Open/On hold prepared, lapsed, revised to Open/Paused: `STORAGE_REFUSED` (`LIVE_SET_SHAPE_CONFLICT`; the lapsed preparation was a root). Fixed by claims 3 and 4; the worker's unlocked materializer UPDATE is gone (`customization-service.ts`, one call removed; the release SQL does it). Tests: lapsed and withdrawn revisions go live; race: release committed first then approval refused, and an approval held open in a second session while the release runs leaves the generation PREPARED. Controls `lapsed-preparation-not-a-root`, `withdrawn-preparation-not-a-root`, `lapse-waits-for-approval` (drops the lock: both commit). The "no approval" re-check in the release function duplicates `staff_review_request_spent`, so the control targets the lock, not that line.
- F3: revise test 1 writes On hold through the gateway; control `application-refuses-undeclared-option` re-pointed there (mutant accepts any well-formed option ID, which verification's probe is not, so only this assertion reds).
- F4: waiter budget stated: 6 tries 50 ms apart, about 0.25 s (`MODULE_STORAGE_MIGRATION_LOCK`), not 5 s; the test comment is corrected and the 10 s bound kept. The cache is least recently used, bounded at 512 entries, trimmed only when a check ends (`RetiredPlanCache`); unit test and control `retired-cache-least-recently-used`. Cold first prepare measured (claim 6 numbers below). Not done: warming outside the lock.
- F5: an unreadable plan's own APPLIED element objects (exact physical names from its generation's records) are not surplus; a change naming one is compared with it. Test and control `unreadable-plan-refuses-only-itself`.
- F6: the history reader also returns `from_release_id` of swaps. Test (history row of its own activation removed) and control `swapped-from-was-live`; `was-live-never-inert` now declares both kills.
- F7: requiredness changes tested; partitioned tables get their own sentence; wording in ADR-0011 and claim 2.
- F8: other companies' generation IDs are no longer named (`a retired generation of another company`); `STORAGE_REFUSED` reads with the next step (asserted in the F2 test).
- F9: docgen bill copy scenario (invoice-line Item required in that test's world; a blank Part refuses by name). Control `docgen-required-copy-refused`.
- Ports: merged BATCH-248B, then BATCH-247 `5ff507414` (CI download patterns: both sides fixed the same thing; BATCH-248B's spelling kept). Migration renumbered 0204 -> 0210 (`renumber-migrations.mjs`). BUILDER-PENDING-1's control re-pointed at the retire's new home (reproduced red).
- addField key: APPROVED by the orchestrator as its own packet FIELD-ID-CHOICE, not here. Conditions: no key = today's field ID byte for byte; explicit and validated, fixed once released; both builders can set it; no automatic `<slug>_2`.

## Cost (claim 6; sandbox PostgreSQL 16, real first-party application)

Lock-held `prepare` (warm / cold) and live check, ms, with 0, 10 and 100 abandoned changes: 358 / 358, 235; 533 / 1416, 402; 1198 / 7371, 1759. Cold is the first prepare on an empty retired-plan cache, as after every restart. A concurrent prepare or go-live waits about 0.25 s for the storage lock, so it is refused `MIGRATION_LOCK_TIMEOUT` ("send the change again") while a warm 1.2 s or a cold 7.4 s prepare holds it at 100. The first round measured 8.7 s per prepare at 100 with no cache. Cache: 102 plans held at 100 (bound 512). PostgreSQL stops at 1600 columns per table, dropped ones included; nobody is told yet (follow-up 3).

## Gates (sandbox PostgreSQL 16, Node 22.23.5; 22.22.2 not installed; no digest test touched)

- typecheck (tsc, 5120 MB) exit 0; eslint and prettier clean on touched files; `regen-shared --check` current; `expected-red validate` OK (4545 entries, 400 manifests).
- PostgreSQL, each file run whole on this tree: `module-storage-revise-after-refusal` 8/8, `staff-revise-after-lapse` and the race (one file then, 2/2; split afterwards for shard budgets, 210 s and 198 s measured), `module-storage-retired-generation` 4/4, `module-storage-transition` 25/25 (the schema snapshot test passes with the regenerated snapshot), `staff-storage-refusal` 2/2, `staff-review-requests` 1/1, `staff-field-preview` 5/5, `docgen-bill` 20/20, `module-storage-retired-cost-first-party` 1/1. Unit: `retired-plan-cache` 2/2, staff sentence suites 21/21.
- Controls reproduced red and restored: `STORAGE-RETIRE-2` 13/13 (5 from the first round, three of them re-pointed or made exact; 8 new), `STORAGE-RETIRE-1` 4/4, `BUILDER-PENDING-1#builder-pending-interrupted` 1/1. `X5-DOCGEN-2` 15/15 (its test world now requires the invoice-line Item). Architecture: record-claim fidelity 11/11; reachability, hygiene and expected-red live-target 48/49; the one failure (`matrix lock and legacy-process waits fail busy at their bounded deadline`) fails the same way on BATCH-248B `3f1ca0002` in this sandbox.

## Not verified

Full CI. The release replay snapshot (`fresh-tenant-full-replay`) was not regenerated (needs the release lineage run). A truly simultaneous approval across the 23-hour boundary is shown by the lock and by reading, and by the held-open test. Import, workflow, AI-tool and definer writers of choice fields: by reading only.

## Follow-ups

1. FIELD-ID-CHOICE (above); record types need the same.
2. Account failed attempts once attempt outcomes are readable.
3. Tell a person before a shared table nears 1600 columns.
4. 0207's release resets the request's `updated_at`, so a window-lapsed request reads open again; the reader does not rely on it (claim 3).

## Test it yourself

`PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/staff-revise-after-lapse.test.ts` (about 8 min): a choice field's review lapses, the author sends other options and it goes live; the same after a withdrawal; an approval and a lapse never both win. `test/postgres/module-storage-revise-after-refusal.test.ts` (about 30 s) covers the materializer cases, including two companies.

Record-claim base: the merge of BATCH-248B and BATCH-247 into this branch (`ffbd880d`); the first round's paths are in its own claim at `1ab38252`.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"STORAGE-RETIRE-2","base":"ffbd880d5c1fd68ffb10661f221a1a5579cbe312","head":"ebc11cf7ede62c03e37b33bb2069523569e82b8f","changedPaths":["db/migrations/0204_storage_ever_active_releases.sql","db/migrations/0210_storage_ever_active_releases.sql","db/schema.snapshot.json","docs/decisions/ADR-0011-compiled-module-storage-transitions.md","docs/execution/packets/STORAGE-RETIRE-2.md","package.json","packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/module-storage-materializer.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BUILDER-PENDING-1.expected-red.json","test/evidence/STORAGE-RETIRE-2.expected-red.json","test/helpers/module-storage-gateway-write.ts","test/helpers/module-storage-retire-harness.ts","test/helpers/reachability-producers.ts","test/postgres/docgen-bill.test.ts","test/postgres/module-storage-retired-cost-first-party.test.ts","test/postgres/module-storage-revise-after-refusal.test.ts","test/postgres/staff-review-lapse-race.test.ts","test/postgres/staff-revise-after-lapse.test.ts","test/unit/retired-plan-cache.test.ts"],"symbols":[]}
```
