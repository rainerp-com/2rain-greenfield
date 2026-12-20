# OWNER-ACTIVATION-3 — The staff worker stays alive, owners see a stuck go-live, and upgrades follow the owner's setting

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/arpabove/arp/actions/runs/50594610357
Base: `6d8706b7c` (`packet/OWNER-ACTIVATION-2`, accepted). Migration `0194_staff_activation_settings` (two tables, three functions, grants below). No new permission; no Critical file edited.

## Review items -> what changed

1. Orchestrator (1) / D1, supervisor ends when its last child exits -> the restart timer is no longer un-ref'd; pending restarts are kept and cleared on SIGINT/SIGTERM. Two process tests: `staff services` whose only worker cannot start (exits 1, restarted at 1 s then 2 s), and whose only worker is killed with SIGKILL (a new worker process appears). **Correction to OA-2 record item 10**: before this packet the supervisor restarted a crashed service only while another service was still running; with `STAFF_SERVICES=worker` it ended (exit 0) instead.
2. Orchestrator (2) / D2, a wrong password is `WAITING` forever -> after five waiting passes in a row (`ACTIVATION_NOTICE_AFTER`) the worker writes `platform.staff_activation_waits`, and Customize shows "An approved change is waiting to go live" with a plain reason (a refused login: "The staff worker's database login was refused (28xxx: wrong password, or the login is not allowed) ..."). The approval stays usable; nothing is counted; the notice disappears once the change verifies or is given up.
3. Orchestrator (2) / D5, give-up of a swapped attempt -> a committed switch is never given up: the worker keeps finishing it (and shows a waiting notice if that keeps failing), and the give-up guard now refuses `staffActivation.giveUpSwapped`. Journey: K's switch is cut, a worker already past its limit finishes it.
4. Orchestrator (3) RULING, owner setting -> `platform.staff_activation_settings` (versioned, append-only, per tenant and environment: the company the staff realm serves). Page `/?customize=activation` ("Go-live settings", linked from Customize): "Make it live automatically (Recommended)" (default) or "Wait until an operator makes it live". `staff_activation_settings_set` refuses anyone but a staff owner (existing `staff-owner` role). The worker picks up a new upgrade only when the setting is automatic AND `STAFF_WORKER_UPGRADES` is not `hold` (the deployment can force it off, never on). Designs are unaffected.
5. D3, storage login check skipped -> until the materializer login check has passed it runs again before every go-live. Journey: an impostor login that could not log in at open is refused once it can (`FAILED`), nothing goes live.
6. D4, false "did not go live" -> an attempt whose change is already live returns `ALREADY_LIVE`: not counted, never given up, not written to stderr.
7. D6, hold blocks a cut swap -> the upgrade arm of discovery accepts any attempt with a swap receipt; the hold stops only new go-lives (journey: K forged as an upgrade, held by owner and deployment, finished).
8. D7, raw error shown -> the give-up row and Customize carry the refusal's own code and sentence, or for any other failure "An internal check stopped the switch. The details are in the staff worker log; contact support."; the raw text stays in the worker's output.
9. T1 -> a design goes live for the first time through a spawned `staff activations` process reading the release files from their default paths (H).
10. `hold` untested -> the owner hold, the deployment hold and automatic are each proved on discovery (G forged as an upgrade) with a control each; there is still no real staff-approved upgrade fixture, so an upgrade has not gone live end to end.
11. Not done: `identity`/`erp` under `staff services` are still covered only by the environment unit test; the process test still does not assert the worker child lacked `STAFF_IDENTITY_DATABASE_URL`; no control for the give-up guard's other refusals or for the notice clearing after another go-live.
12. From-blank debts: none removed (as OA-2 item 12). Migration number 0185 claimed: collides with whatever takes 0185 after the 0184 renumbering; `expectedTableCount` 282 -> 284 and `db/schema.snapshot.json` will conflict likewise.

## Decisions

1. "Stored with the company" = the staff realm's tenant and environment, where its releases and approvals live; a per-legal-entity setting would have no meaning for a release.
2. Grants (migration 0185): `staff_activation_settings` has no table grant (definers only); `EXECUTE` on `..._effective()` to runtime and verifier, on `..._owner()` and `..._set(text)` to runtime. `staff_activation_waits`: `SELECT, INSERT, UPDATE` to the verifier (a notice is kept current), `SELECT` to runtime; a guard limits it to unverified staff-approved attempts, fixes its identity, and refuses delete. The give-up guard is replaced to also refuse swapped attempts. None grants authority over releases.
3. A forged-row check runs the activation tick alone: the decision verifier would re-apply the passkey decision to a forged approval (seen once in lane as a twin approval).
4. A give-up still does not cancel the kernel attempt; the doc says an operator can still run `staff activate`.

## Controls (`test/evidence/OWNER-ACTIVATION-3.expected-red.json`)

`supervisor-unrefs-restart` (kills both supervisor tests), `worker-never-records-waiting`, `publisher-skips-storage-login-recheck`, `worker-gives-up-committed-switch`, `worker-holds-committed-upgrade`, `worker-ignores-owner-setting`, `worker-ignores-deployment-hold`, `worker-reports-already-live-as-failure`, `give-up-shows-internal-text`. Re-pointed (same mutation, reshaped source): OA-1 `worker-retries-past-limit`, OA-2 `worker-skips-cut-verification-resume`.

## Gates (in lane)

- `tsc --noEmit` (5120 MB): 0 errors. ESLint and Prettier on the 14 touched code/test files: clean.
- PostgreSQL: `staff-owner-activation-recovery` 1/1 (337 s), `staff-owner-activation` 1/1 (111 s); both re-passed on the committed tree inside every expected-red run. `check-schema`: migrations 185/185, schema drift PASS; `db/schema.snapshot.json` regenerated; fresh-tenant replay snapshot regenerates identical.
- Unit: `staff-services` 4/4 (two new process tests); 152/152 across it and nine customize/surface unit files.
- Architecture: 369/377; the 8 reds are 7 matrix lease/container tests under root and one commit missing from this shallow clone, all red on the base too (`record-state-writers` was red on this branch until the waiting-notice upsert was listed; now 10/10).
- `regen-shared --check`: current. `expected-red validate`: OK (3899 entries).
- Expected-red: OA-3 9/9 reproduced red and restored; re-pointed OA-1 `worker-retries-past-limit` and OA-2 `worker-skips-cut-verification-resume` 2/2. `publisher-skips-storage-login-recheck` reds on the "unchecked storage login used" assertion; the run does not separate a mutant that went live from one the storage step refused another way.
- Full CI not run; it rides the orchestrator batch.
- Record-claim head is the last code commit (`8f2af1777`); the only commit after it adds this record.

## Test it yourself

1. Install PostgreSQL as in the lane brief, then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/staff-owner-activation-recovery.test.ts` (about six minutes) and `node --import tsx --test test/unit/staff-services.test.ts` (seconds).
2. Expect: the supervisor restarts its only worker; a design goes live through a spawned process; the owner opens Go-live settings (Recommended: automatic), holds upgrades, and a held upgrade is not picked up while a committed one is finished; a give-up shows a plain sentence.
3. `staff-owner-activation.test.ts`: with the storage login refused, Customize shows "An approved change is waiting to go live" with the reason.

## Not verified

- A real staff-approved upgrade going live (no fixture); a wrong password end to end (the fixture database trusts every login, so 28000 stands for the 28xxx class); supervisor restart timing beyond the first two back-offs.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"OWNER-ACTIVATION-3","base":"6d8706b7c5a6cdac5aa4ee943ff35207bff715e6","head":"8f2af177764afada6696c98c2f53fae175ee8512","changedPaths":["apps/api/src/pilot-composition-root.ts","apps/api/src/staff-decisions.ts","apps/api/src/staff-main.ts","apps/api/src/staff-publisher.ts","apps/api/src/staff-services.ts","apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/customize-screen.ts","apps/web/src/surface-runtime.ts","db/migrations/0194_staff_activation_settings.sql","db/schema.snapshot.json","docs/execution/packets/OWNER-ACTIVATION-2.md","docs/execution/packets/OWNER-ACTIVATION-3.md","docs/operations/staff-signin.md","packages/postgres-provider/src/staff-field-preview.ts","test/architecture/record-state-writers.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/OWNER-ACTIVATION-1.expected-red.json","test/evidence/OWNER-ACTIVATION-2.expected-red.json","test/evidence/OWNER-ACTIVATION-3.expected-red.json","test/helpers/staff-browser-fixture.ts","test/postgres/staff-owner-activation-recovery.test.ts","test/postgres/staff-owner-activation.test.ts","test/unit/staff-services.test.ts"],"symbols":[]}
```
