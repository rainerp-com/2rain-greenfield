# HARDEN-1 — Fix-forward of the c47003ed9 Critical read, and code scanning's open findings

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
Base: `c47003ed9`; merged `origin/claude/batch-246b` at `f835d1172` (orchestrator ruling 1), so the claim's base is that tip. No migration. No grant or permission added or widened.
CI tier: full https://github.com/arpabove/arp/actions/runs/50626026152

## What exists, what was missing, the slice

- Before: `staff services` started `identity,erp,worker` under one OS account behind an environment-name filter; raw exception text was stored in append-only give-ups (0190) and shown on Customize; a failing give-up write stopped every pass; 0190 had no behaviour test; an upgrade's own `authored_by` was compared nowhere.
- Slice: the brief's five points (claims 1-7 below), then the independent review of `3cb347154` (REVISE) and the orchestrator's rulings (section "Review items"). Follow-ups under "Not verified".

## Claims

1. M1. Default `STAFF_SERVICES` is `identity,erp`. Before any process starts, `assertSeparateWorkerAccount` throws `StaffServicesRefusal` for `worker` beside `identity`, `erp`, `contact` or `scanner`, or for any of those while the supervisor's environment holds a database setting no listed service owns (`isDatabaseSetting`: any `*DATABASE_URL` or `PG*`; the same list as the child filter, so a new name fails closed), unless `STAFF_SERVICES_SHARED_ACCOUNT=accept-worker-beside-internet-facing`. `staff-main.ts` prints the refusal's sentence (setting names only). No script, image, compose file or unit uses `staff services`; no deployment or demo touched.
2. L1. FAILED stores and shows one fixed sentence, "An internal check stopped the switch. The details are in the staff worker log; contact support." The worker log's `detail` keeps paths, identifier names, PostgreSQL's code/table/constraint/column/routine, the error name and two product stack frames; it drops quoted data, addresses (with or without a scheme) and password-like settings with any prefix. REFUSED keeps its coded sentence.
3. L3. A give-up or waiting-notice write that fails is reported `FAILED` (`GIVE_UP_NOT_RECORDED` / `WAIT_NOT_RECORDED`, redacted detail), never thrown out of the pass, never counted, and retried next pass.
4. L2. The recovery journey proves 0190's trigger (as redefined by 0194), policy and grants as behaviour (tenant scoping, runtime cannot insert, append-only, verified/non-staff attempts refused).
5. Upgrade author. Reachable (`draftUpgrade` reuses a release staged by someone else and records the current person as `authored_by`). Through the staff worker, `activateApprovedAttempt` refuses `CUSTOMIZE_NOT_APPROVED` when the approver is the upgrade's author. `staff activate` and the database rule do not compare it yet: UPGRADE-AUTHOR-RULE.
6. Code scanning (alerts API 403; judged from the brief's list): the five regular expressions replaced by linear forms with equal results (`linear-text.ts`, `guide-tour.ts`); the four cookie findings are false positives (`__Host-`, `Secure; HttpOnly; SameSite=Lax`, server keeps SHA-256 only); `evidence.yml` saves no cache and a fork cannot reach main's cache. Test-file findings not listed (403).
7. minimatch override 11.0.10 (fixes GHSA-c859-jr93-m5j4, GHSA-3924-r96c-gp9w); 3.1.5 outside both ranges; lockfile diff minimatch only.

## Review items -> what changed

- Ruling 1, merge: batch-246b merged by hand. One fixed sentence survives (the batch's wording, now `UNEXPECTED_ACTIVATION_FAILURE`; `INTERNAL_FAILURE` removed); the redacted `detail` survives; the batch's `recordWait` inside the pass is wrapped like the give-up write (new test in `staff-owner-activation.test.ts`, control `failed-wait-write-stops-the-pass`). Give-up condition is `!swapped && count >= limit` with the catch. Two OWNER-ACTIVATION controls re-pointed at the merged text, same mutation (`supervisor-passes-other-credentials`, `worker-never-records-waiting`); `give-up-for-verified-attempt` re-pointed at 0194, which redefines the guard.
- B1: `runtime-writes-give-up` pinned in `PINNED_UNCLASSIFIED` (GRANT; no later migration grants on the table, checked to 0202); tally comment recounted (11 GRANT, 6 DO, 2 DO UPDATE, 3 INSERT, 1 ALTER FUNCTION, 4 unnamed constraints = 27); `CLASSIFIED` regenerated to 1372 after the merge. The whole file ran: 13/13.
- B2: `StaffServicesRefusal`, printed by `main().catch` beside `CompiledReleaseRefusal`. New unit test spawns the real `staff-main.ts services` and reads stderr (sentence, no value, not the generic line). Control `supervisor-refusal-unexplained`.
- M1 (ruling 3): refusal covers every privileged database setting from one list (above); unit test over installer, materializer, verifier, worker runtime, `PGPASSWORD`, `PGUSER`, `PGPASSFILE`, `PGSERVICEFILE`, a new `*_DATABASE_URL` name and another service's login. Control `supervisor-accepts-privileged-login-beside-internet-facing`. Doc says what the supervisor cannot see.
- M2 (ruling 4): worker refusal kept; control claim narrowed to "through the staff worker". `staff activate` not changed: it runs on the verifier login only, which has no read on `customization_upgrades`, so the check needs a grant (not a few lines). Follow-up UPGRADE-AUTHOR-RULE (after STAFF-APPROVAL-MERGE-1).
- Ruling 5: `scanner` counted as exposed (the earlier "scanner,worker allowed" assertion now requires a refusal; control `scanner-shares-account-with-worker`). Redaction: leading `\b` dropped, prefixed keys and bare `user:pass@host` redacted; paths and identifiers kept; name + two frames kept. Control `worker-log-keeps-prefixed-password`.
- L1 (ruling 6): the give-up notice names the change (its label, or "An upgrade") and its attempt id. Control `give-up-notice-unnamed`.
- L4: doc says a lasting write failure shows in the log every pass, never on Customize. L5: HARDEN-1 ledger row added (one row per packet); it notes the default no longer starts the worker.

## Controls (`test/evidence/HARDEN-1.expected-red.json`, 12)

Original 6 (`raw-failure-…` and `give-up-for-verified-…` re-pointed) plus `supervisor-refusal-unexplained`, `supervisor-accepts-privileged-login-beside-internet-facing`, `scanner-shares-account-with-worker`, `failed-wait-write-stops-the-pass`, `worker-log-keeps-prefixed-password`, `give-up-notice-unnamed`.

## Gates (in lane, sandbox PostgreSQL 16, final tree)

- `tsc --noEmit` (5120 MB): 0 errors. Prettier on 29 touched files and ESLint on 21 touched `.ts` files: clean. `regen-shared --check`: current. `expected-red validate`: OK (4347 entries, 382 manifests).
- Architecture: `expected-red-live-target.test.ts` whole file 13/13 (B1). `repository-hygiene.test.ts` 12/13: `matrix lock and legacy-process waits…` fails with `docker ps failed` (no Docker in the sandbox); it fails the same way on the untouched batch tip `f835d1172`.
- Unit: `staff-services` 9/9, `staff-activation-failure-text` 3/3, `linear-text` 3/3 (15/15).
- PostgreSQL: `staff-owner-activation-recovery` 1/1 (290 s); `staff-owner-activation` 1/1 (94 s); each also green as the restored baseline of every control run below.
- Release digests on Node 22.22.2: `check:app-release` and `check:demo-release` exit 0; `apply-split-digests` 1/1.
- Expected-red, all reproduced red and restored on the final code: HARDEN-1 12/12 (6 unit, 1 on `staff-owner-activation`, 5 on the recovery journey). Re-run because their tests or text changed: OA-1 `worker-skips-exact-swap-trigger-check`, `worker-retries-past-limit`; OA-2 `supervisor-passes-other-credentials`, `worker-rediscovers-given-up-attempt`, `publisher-activates-author-approved`; OA-3 `worker-never-records-waiting`, `give-up-shows-internal-text` (7/7). The last one no longer went red after the merge (once the stored reason was already the fixed sentence, the old mutation changed nothing); it now mutates the owner sentence in `describeRefusal`.

## Test it yourself

1. `STAFF_SERVICES=identity,erp,worker corepack pnpm --filter @north-star/api staff services` exits 1 and prints "staff services will not start the worker beside identity, erp under one operating-system account: …". With `STAFF_INSTALLER_DATABASE_URL` or `PGPASSWORD` set, `STAFF_SERVICES=identity,erp` refuses and names the setting. `STAFF_SERVICES=worker` starts.
2. `node --import tsx --test test/unit/staff-services.test.ts test/unit/staff-activation-failure-text.test.ts test/unit/linear-text.test.ts` — 15 passes.
3. With PostgreSQL as in the lane brief: `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/staff-owner-activation-recovery.test.ts` (about 5 minutes). Customize shows "“Carrier code” (attempt …). It was refused 1 times and will not be retried: An internal check stopped the switch. …", never the raw error.

## Not verified

- Code-scanning alert list and test-file findings (API 403); GitHub repository settings.
- UPGRADE-AUTHOR-RULE: the database approval rule and `staff activate` do not compare an upgrade's author (needs a migration and/or a verifier read).
- Two units or two supervisors under one account (undetectable by the supervisor; doc only). `WAITING` reasons stay raw in the log by design.
- `scripts/check-records.sh` (needs history absent here). Full CI not run (no dispatch, by brief). Local Node is 22.23.5; digest checks ran on a downloaded 22.22.2.
- The claim's head is the last code commit; the one commit after it is this record (documentation only).

## Decisions

1. The batch's fixed sentence wins (already in the doc and the OA-3 control). 2. `scanner` is exposed. 3. `staff activate` stays unchanged rather than widen the verifier's reads. 4. Node's own stack frames are left out of the log.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"HARDEN-1","base":"f835d11725423cc037177aa59f6d3ab332a4049a","head":"22bab337f61928316010ec6c4dcd2b55ed1fd246","changedPaths":["apps/api/src/staff-decisions.ts","apps/api/src/staff-main.ts","apps/api/src/staff-services.ts","apps/web/src/component-registry.ts","apps/web/src/guide-tour.ts","apps/web/src/surface-runtime.ts","docs/execution/ledger.md","docs/execution/packets/HARDEN-1.md","docs/operations/staff-signin.md","package.json","packages/canonical-model/src/line-totals.ts","packages/canonical-model/src/linear-text.ts","packages/canonical-model/src/logical-field.ts","packages/canonical-model/src/posted-charge-values.ts","packages/customization/src/presentation-revision.ts","packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/staff-field-preview.ts","pnpm-lock.yaml","pnpm-workspace.yaml","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/HARDEN-1.expected-red.json","test/evidence/OWNER-ACTIVATION-2.expected-red.json","test/evidence/OWNER-ACTIVATION-3.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/staff-owner-activation-recovery.test.ts","test/postgres/staff-owner-activation.test.ts","test/unit/linear-text.test.ts","test/unit/staff-activation-failure-text.test.ts","test/unit/staff-services.test.ts"],"symbols":[]}
```
