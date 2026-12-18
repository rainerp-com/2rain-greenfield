# OWNER-ACTIVATION-2 — The deployment starts the staff worker, and approved designs go live with no operator command

Status: Built (merged at 42c78db2d); integrated batch-244 verified at 4754e6419
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50340332397
Base: `3a68f1910` (`packet/OWNER-ACTIVATION-1`, accepted). Migration `0190_staff_activation_give_ups` (new table, one grant pair, below). `.github/workflows/ci.yml`: the recovery journey runs in its own shard (111 on its base; 122 in batch-244, which already had 111-121), wired as shard 121 was.

## What the review left -> what changed

1. Worker never started as a process -> `staff services` (`apps/api/src/staff-services.ts`) is the deployment composition: it starts `identity`, `erp` and `worker` (`STAFF_SERVICES`) as separate child processes, restarts one that exits (1-60 s back-off) and stops all on SIGTERM. The recovery journey spawns `staff services` and `staff activations` as real processes against the fixture database.
2. L1, swap cut before verification -> a pass finds an attempt whose swap committed (regardless of fence) and finishes it with the kernel's own `reconcileActivation` on the verifier login; it never activates anything new. The journey cuts A between swap and verification; the spawned worker process serves A with no command.
3. L2, cut after verification, before the scope move -> every pass first calls the service's new `reconcileServing()` (`#locked` with nothing inside: the one repair every change runs), and again after a go-live. The journey cuts E at `afterSwapBeforeScope`; one `staff activations` process repairs the scopes and the owner posts stock.
4. L3, transient refusals counted, give-up invisible -> `CUSTOMIZE_ACTIVATION_WAITING`/`UNCONFIRMED`, Node network errors and PostgreSQL classes 08/28/53/57, 40001, 40P01, 55P03 are `WAITING`, never counted (storage login down included). After the limit the attempt is written to `platform.staff_activation_give_ups` with its reason, reported `GAVE_UP` once, and shown at the top of Customize ("An approved change did not go live ... <reason>") until another change goes live.
5. L4, stale approvals rediscovered forever -> discovery requires an unexpired approval at the live fence (unless its swap committed), a named change, and no give-up row. Superseded and expired approvals are each proved not picked up, by this worker or a restarted one.
6. L5 -> `REFUSED` only for `CustomizationServiceRefusal`/`ModuleStorageMaterializationError`; connection errors are `WAITING`; `staff activations` exits 1 on failure or give-up, 75 while waiting; a dead database makes discovery throw.
7. L6 -> documented: a one-shot run keeps no count and never gives up; only `staff worker` does.
8. L7 -> `activateApprovedAttempt` refuses `CUSTOMIZE_NOT_APPROVED` when the approver is the release's maker or the change's `authored_by` (journey: forged author approval refused).
9. L8, logins -> see Decisions 1-2. Each derived login takes its own URL (`STAFF_WORKER_RUNTIME_DATABASE_URL`, `STAFF_MATERIALIZER_DATABASE_URL`, `STAFF_MODULE_RUNTIME_DATABASE_URL`) and is checked to be exactly its role; the publishing login must reach the same server, database and staff realm as the verifier.
10. L9 -> a throwing pass is written `STAFF_WORKER_PASS_FAILED` and retried with back-off (to ten intervals); the supervisor restarts a crashed worker. (Corrected by OWNER-ACTIVATION-3: only while another service was still running; when the last child exited the supervisor itself ended. OA-3 fixes it.)
11. Upgrades -> **staff-approved customization upgrades are made live automatically** by the same worker. The setting that turns that off is `STAFF_WORKER_UPGRADES=hold` (deployment configuration, read by the worker): held upgrades wait for `staff activate <attempt>`. There is no signed-in owner setting for it; adding one needs a stored setting and a permission, which this brief did not grant.
12. From-blank debt `serviceActivatesApprovedRelease` -> not retired here: `packet/FROM-BLANK-JOURNEYS-1` is not in this base and stacking is forbidden. After both land, its fixture's `activate: (patch) => serviceActivatesApprovedRelease(...)` and the seven helper calls `review.activate(patch)` become `review.activations()` (one worker pass, no patch from the test), and the debt leaves both journeys' expected sets.

## Decisions

1. One worker process holds the publishing (installer-owned), verifier and storage logins. Why: going live is the publishing service's `#activate` under one release-scope lock held on the admin connection; storage preparation (materializer pool) and the swap and verification (verifier pool) run inside that lock. Splitting them across processes means copying or re-sequencing the go-live checks, which the first review forbade. Limits: the identity and ERP processes never receive these logins (`serviceEnvironment`, unit test plus control); each login is its own pool, checked as exactly its role; only `activateApprovedAttempt` and `reconcileServing` are reachable; the doc says the worker is as privileged as the installer and belongs on the installer's host.
2. New table + grants (migration 0190; 0184 on its base, renumbered at the batch-244 merge): `staff_activation_give_ups`, FORCE RLS by tenant, `SELECT, INSERT` to `north_star_activation_verifier`, `SELECT` to `north_star_runtime`, append-only, insert only for a staff-approved attempt that never verified. Needed because the brief requires the give-up reason on the Customize screen, and no existing table both the verifier can write and the runtime can read holds a reason. It grants no authority over releases.
3. A give-up records a row only; it does not cancel the kernel attempt (`staff activate <attempt>` stays possible for an operator).
4. Concurrent pending designs are refused by the Builder (stale), so "superseded" is proved by forging one approval's fence one behind the live pointer, and "expired" by moving it 100 years back.

## Controls (`test/evidence/OWNER-ACTIVATION-2.expected-red.json`)

- `worker-skips-cut-verification-resume`, `worker-skips-serving-repair`, `worker-counts-retryable-refusals`, `worker-rediscovers-given-up-attempt`, `worker-rediscovers-superseded-approval`, `worker-rediscovers-expired-approval`, `publisher-activates-author-approved`, `supervisor-passes-other-credentials`.
- OA-1's `worker-retries-past-limit` now kills the recovery journey (its scenario moved there because a give-up is now permanent).

## Gates (in lane)

- `tsc --noEmit` (5120 MB): 0 errors. ESLint and Prettier on the 12 touched code/test files: clean.
- PostgreSQL: `staff-owner-activation-recovery` 1/1 (about 180-250 s), `staff-owner-activation` 1/1 (114 s), `staff-supplier-settlement` 1/1 (151 s).
- Unit: `staff-services` 2/2, plus 117/117 in the web-surface and Builder unit files. Architecture: 352/357 and lock-observability 26/28; every red (matrix leases and container sweeps under root, a commit missing from this shallow clone) is red on the base too.
- Schema snapshot regenerated locally (184 migrations); the fresh-tenant replay snapshot regenerates identical. `regen-shared --check`: current. `expected-red validate`: OK (3890 entries).
- Expected-red: OA-2 8/8 reproduced red and restored; OA-1 `worker-retries-past-limit` and `worker-skips-storage-preparation` 2/2 re-run on this tree.
- Full CI not run; it rides the orchestrator batch.

## Test it yourself

1. Install PostgreSQL as in the lane brief, then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/staff-owner-activation-recovery.test.ts` (about four minutes).
2. Expect one pass: a go-live cut before verification is finished by the `staff services` worker process; stale approvals are skipped; a scope cut is repaired by one `staff activations` process and stock posts; an author-approved forgery is refused; a repeatedly refused change is given up once and the Customize page says why.
3. Deployment: `STAFF_SERVICES=identity,erp,worker corepack pnpm --filter @north-star/api staff services` (settings in `docs/operations/staff-signin.md`).

## Not verified

- `STAFF_WORKER_UPGRADES=hold` (no staff-approved upgrade fixture); `identity`/`erp` under `staff services` (unit test of their environment only); supervisor restart timing.

## Integration (batch 244)

Batch-244 integrator: Critical: migration 0190. Its direct grants (verifier INSERT+SELECT, runtime SELECT on `platform.staff_activation_give_ups`) were added to `application-grants.tsv` at integration and are owed a post-merge Critical read.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"OWNER-ACTIVATION-2","base":"3a68f1910477fa28a63f61d42981c769a7db8d82","head":"92e95ce6b4904a770566544fab28eabdda9e2a0f","changedPaths":[".github/workflows/ci.yml","apps/api/src/staff-decisions.ts","apps/api/src/staff-main.ts","apps/api/src/staff-publisher.ts","apps/api/src/staff-services.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","db/migrations/0190_staff_activation_give_ups.sql","db/schema.snapshot.json","docs/operations/staff-signin.md","package.json","packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/staff-field-preview.ts","scripts/run-matrix.sh","test/architecture/repository-hygiene.test.ts","test/architecture/tenant-completeness.manifest.json","test/architecture/test-lock-observability.test.ts","test/evidence/OWNER-ACTIVATION-1.expected-red.json","test/evidence/OWNER-ACTIVATION-2.expected-red.json","test/helpers/reachability-producers.ts","test/helpers/staff-browser-fixture.ts","test/postgres/staff-owner-activation-recovery.test.ts","test/postgres/staff-owner-activation.test.ts","test/unit/staff-services.test.ts"],"symbols":[]}
```
