# OWNER-ACTIVATION-1 — An approved design goes live without a publishing-service call

Status: Built (merged at 3a68f1910); integrated batch-242 verification in progress.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50264877820
Base: `357561176` on `claude/batch-239`. Branch `packet/OWNER-ACTIVATION-1`. No migration, no grant, no Critical file edited.

## Choice (written before building; revised after review)

1. Shape: automatic. The staff worker (`staff worker`, a long-running loop) runs one pass every 30 s: pending passkey decisions, then activations.
2. No signed-in request is involved, so no permission is read, added or widened, and no ERP request gains a database role.
3. Discovery runs on the verifier login (`north_star_activation_verifier`): staff-proof approvals by someone other than the author, with no terminal outcome and no finished verification.
4. Each found attempt goes live only through the publishing service's new `activateApprovedAttempt`, which runs `activate` itself with the approval pinned to that attempt: every go-live check, storage preparation, swap and inventory-scope move is the publish path's own code, not a copy.
5. The service is the installer-owned `PostgresCustomizationService`; its swap and verification run on the verifier login (as on the staff publish path) and its storage worker on the materializer login, checked on open.
6. A refusal is reported with its code and reason, any other error as `FAILED`; after 5 failures an attempt is `GAVE_UP` (reported every pass, not retried until restart).
7. A signed-in "Make it live" action was rejected: it adds a form, a permission question and a request record for the same end state.
8. No storage-preparation worker process existed (only a test helper); storage is prepared inside the publish path the worker calls.

## Review fixes (REVISE on `804e2afa3`)

1. Go-live checks: the tick now calls `CustomizationService.activateApprovedAttempt` (`customization-service.ts`), so upgrade base, agent operations, stored-structure cycle, report-index readiness, restriction roles and the exact-swap trigger all run. Tests: revoked restriction role (`REFUSED CUSTOMIZE_TARGET_NOT_FOUND`) and disabled exact-swap trigger, each with a control.
2. Inventory scopes: moved by the service's `#swap`; the journey posts a goods receipt (stock) after the worker's go-live. Control removes the move and the receipt refuses `INVENTORY_POSTING_RELEASE_MISMATCH`.
3. Filters pinned: a forged self-approved row and a forged approval without a staff proof are each not picked up; one control per filter. Other tenant: a real second tenant (`ensureScope`) ticks and finds nothing.
4. Worker: `staff worker` loops the pass (decisions, then activations); `staff activations` runs one pass. The journey's go-live is one pass of that same function.
5. Logins: the materializer login is checked (`assertMaterializerLogin`); pools stay per role. The bare catch is gone: reasons are returned and written to stderr; `staff activations` exits 1 on `FAILED` or `GAVE_UP`; a throwing pass ends the loop non-zero. Retries are bounded (control). The record-claim head is the last code commit; only this record follows it.

## Claims

- Owner designs, a second person approves by passkey, one worker pass prepares storage, swaps and verifies; the reader sees the release only after `SWAPPED_VERIFIED`; the owner posts stock and a bill on it. Zero test-held publishing-service calls.
- Unapproved: a pass after submission finds nothing. Self-approved: the author cannot open a review of their own design; a forged self-approved row is not picked up.
- Storage worker unavailable (login refused): two passes report why, no outcome or swap; the approval goes live later.
- Replay: the next pass finds nothing; swap (1) and verification (1) counts unchanged.
- Supplier journey (`staff-supplier-settlement`) goes live through the same pass.

## Controls (`test/evidence/OWNER-ACTIVATION-1.expected-red.json`)

- `worker-skips-restriction-role-check`, `worker-skips-exact-swap-trigger-check`, `worker-skips-inventory-scope-move`, `worker-skips-storage-preparation`: removing each go-live step in the publish path kills the journey.
- `worker-picks-up-self-approved-row`, `worker-picks-up-unrequested-approval`: deleting each discovery filter kills it.
- `worker-retries-past-limit`, `activation-tick-replays-verified-attempt`, `author-reviews-own-design` (kept).
- Replaced: `activation-tick-ignores-unprepared-storage` (its subject, the kernel-only path, is no longer the tick's path; `worker-skips-storage-preparation` holds the same claim).
- No single mutation reaches the other-tenant claim: the discovery filter, FORCE row-level security and the service's own tenant scope each hold it alone. Unapproved: an attempt row exists only with its approval (FK).

## Gates (in lane)

- `tsc --noEmit` (NODE_OPTIONS=--max-old-space-size=5120): 0 errors. ESLint and Prettier on the 8 touched code/test files: clean.
- PostgreSQL: `staff-owner-activation.test.ts` 1/1 pass (100 s); `staff-supplier-settlement.test.ts` 1/1 pass (125 s).
- `test-reachability` + `expected-red-live-target`: 36/36. `node scripts/regen-shared.mjs --check`: current.
- Expected-red: 9/9 reproduced red and restored (about 55 min), on committed `b39feee`; only docs changed after it.
- Full CI not run here; it rides the orchestrator batch.

## Test it yourself

1. Install PostgreSQL as in the lane brief, then run `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/staff-owner-activation.test.ts`.
2. Expect one passing test (about two minutes). It signs in an owner, builds a supplier bill design, has a second person approve it, shows refusals (storage unavailable, revoked role, disabled trigger), then one worker pass makes it live and the owner receives stock and posts a 12.34 bill.
3. In a deployment: set `STAFF_ACTIVATION_DATABASE_URL` and `STAFF_PUBLISHING_DATABASE_URL`, then run `corepack pnpm --filter @north-star/api staff worker`; refusals print `STAFF_ACTIVATION_*` lines on stderr.

## Not verified

- `staff worker` / `staff activations` (staff-main) were not started as processes; the test runs the same pass function they run.
- Failure counts live in the worker's memory; a restart retries given-up attempts.
- Upgrade-base, agent-operation, stored-structure-cycle and report-index refusals run (same code as publishing) but have no test of their own here.
- No CI run of the changed files.

## Decisions

- Route through the publishing service over copying its checks; the worker holds the installer-owned publishing login, never an ERP request.
- Refusal = an error carrying an upper-case code; anything else is `FAILED`.

## Review

Review: ACCEPT on re-review at 3a68f1910. Remaining: no deployed process starts the worker loop; a swap cut before verification is not finished by the worker; transient refusals count toward giving up. Follow-up OWNER-ACTIVATION-2 is in work. Its test runs alone in PostgreSQL shard 115.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"OWNER-ACTIVATION-1","base":"357561176e49d9221cf1c4949e28b3ce22f8dc66","head":"f737c3a3f2b8791851453e6e56fb4a3746912f5d","changedPaths":["apps/api/src/staff-decisions.ts","apps/api/src/staff-main.ts","apps/api/src/staff-publisher.ts","docs/operations/staff-signin.md","packages/postgres-provider/src/customization-service.ts","test/helpers/staff-browser-fixture.ts","test/postgres/staff-owner-activation.test.ts","test/postgres/staff-supplier-settlement.test.ts","test/evidence/OWNER-ACTIVATION-1.expected-red.json","test/architecture/expected-red-live-target.test.ts"],"symbols":[]}
```
