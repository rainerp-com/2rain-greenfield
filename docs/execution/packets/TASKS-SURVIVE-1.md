# TASKS-SURVIVE-1 — a confirmed Task cut by a restart is finished from its record page, each write once; an expired review says so and keeps what was typed

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/arpabove/arp/actions/runs/50639313586
Critical: `db/migrations/0204_task_journal.sql` (new; provisional number), RLS/grant SQL · No STOP · Base `a09b572f1` + `origin/claude/batch-246b` @ `8e8f0bb07`

**Today (evidence).** Confirmation key per process (`semantic-operation-gateway.ts:846`); Task sessions in a process Map (`surface-composition.ts` `sessions`); design proof `tasks-survive-today.test.ts` case c: a counter sale killed between writes stays half done and cannot be finished. **Missing:** any durable Task state; honest wording. **Built (smallest generic slice):** S0 honest refusal; S1 a Task journal for every composition Task (any owner-built record's Tasks, AI-drafted or visual), written from Confirm on. **Left (listed follow-ups):** S2a/S2b grant rows (lane TASKS-SURVIVE-2), S3 typed values before Confirm, S4, S5; Dismiss of a stuck journal; staff-session proof; payment lost-reply run.

## Claims
1. A review drawn by another server or before a restart answers "This review has expired" with **Review again** carrying every submitted value (was: the false "changed after the preview"). A same-server stale review keeps its old answer.
2. At Confirm, before step 0, one statement writes the plan, request keys, rows, reviewed values (`task_journal_open`); before each step its exact input; after it, its read-back and `next`. Nothing before Confirm.
3. Killed after **each** of the counter sale's 11 writes (after commit, before the journal recorded it) and killed while the shipment write waits: Finish on the record page runs exactly the remaining steps; books hold one sale, amounts asserted (37.50 / 12.50 invoiced, paid, balance 0, stock −qty).
4. A cut step is resolved by its own request key's receipt and re-read by id, not replayed: the stock-posting door refuses a same-key replay (`INVENTORY_POSTING_IDEMPOTENCY_CONFLICT`, observed at write 7).
5. Anyone who can open the record sees who started it, when, done and remaining steps (labels only); only the starter can finish (principal compare in SQL); another person holding the cookie can neither finish nor read values.
6. Private values (frame, step inputs, read-backs) are returned only by `task_journal_claim` to a caller presenting the token (SHA-256 is the key) as its starter, and for staff with a live session handle verified by `staff_session_principal`. No role has a table privilege.
7. The sweep (workflow worker only) erases a journal no step of which started, after 1 h, and finished leftovers; never one with a started step.
8. `log_parameter_max_length(_on_error) = 0` on `north_star_runtime` and `north_star_approval_issuer`; oversized/refused journal writes raise fixed messages; no typed value reached the PostgreSQL log (log_statement=all) or the server processes' output.

## Decisions
- The token reaches the record page's Finish as an HttpOnly SameSite=Strict cookie per record+action (7 days, cleared when done; Secure on TLS): pages work without script and the database keeps only the digest. Another browser cannot finish; it sees the status.
- Ruling 7: committed steps are not replayed; their stored read-backs are restored (what the original run bound). The in-flight step uses the receipt check, then the input written first (`task_journal_step` keeps it).
- No `busy_until` lease: two Finishes at once are kept apart by the request keys and receipts; one process keeps today's busy answer.
- Journal open failing (size 256 KB, 50 per person, database) refuses Confirm with the review and typed values kept; nothing runs. Measured: a one-line counter sale's whole journal is 17 411 bytes (11 steps). The 256 KB limits apply to each journal row (frame, each step input, each read-back), not the total; a 100-line Task is not measured.
- Starter name comes from the staff account (`viewer_display_name`); the demo identity has none, so it reads "another person".
- Rulings 1-4, 13-14 concern grant rows (S2): not built here. Signing out does not expire a journal: the starter finishes after signing in again.
- `serving-gateways.ts` untouched: the store is wired like `taskInputReview` (composed runtime, composition root). `request-context.ts` gains `staffSessionHandleParameter` (4 lines); `order-entry-fixture.ts` passes `containerName`; `erp-process.ts` keeps its output.
- Migration 0204 (next free on this tree; integration renumbers). WAL archives, base backups and replicas keep erased journal rows (confirmed step inputs, including typed values such as a cheque number) until their retention ends.

## Slices
- S0 `apps/web/src/surface-runtime.ts` (`renderReviewExpired`), `message-catalog.ts` (`OPERATION_REVIEW_EXPIRED`), `docs/operations/staff-signin.md` (restarts and sticky routing) — Test 1.
- S1 migration 0204, `packages/postgres-provider/src/task-journal.ts`, `apps/web/src/surface-composition.ts` (`resumeTask`, journal calls, `renderTaskJournals`, `withTaskCookieToken`), `app-server.ts` (cookie in/out) — Test 2.

## Controls (`test/evidence/TASKS-SURVIVE-1.expected-red.json`, all run red)
- finish-keeps-request-keys -> claim 3 (new keys on resume make a cut write twice or refuse) · step-input-written-first -> claim 2
- sweep-keeps-half-done -> claim 7 · only-the-starter -> claim 5 (ruling ii) · record-status-has-no-values -> claim 6
- runtime-login-logs-no-parameters -> claim 8 · TASKS-SURVIVE-DESIGN-1 control kept (case c renamed).
- Not controllable in the sandbox: the staff-session compare (ruling iii) — the demo identity has no session.

## Gates
- Sandbox PostgreSQL 16 (fake docker), Node 22.23.5: `tasks-survive-today.test.ts` 9/9 subtests (10 tests) green at `03f3afd7d`, about 7 min; 11 kill points each "finished, one sale".
- Controls: 6/6 TASKS-SURVIVE-1 entries and the design entry ran red with their exact kill sets (`expected-red.mjs run`, two worktrees on local commits differing only in the manifest split; production text identical to head).
- typecheck green; eslint and prettier green on every touched file; `regen-shared --check` current; `check:schema` PASS (snapshot regenerated under C collation: additions only).
- Unit/architecture files touching the changed modules: 467/468; the one red (`repository-hygiene` matrix lock) needs `docker ps`, which the sandbox's fake docker lacks.
- CI shard: the file's tag puts it in `postgres-sales` (ci.yml job, 30-minute timeout); that job's new total is not measured. No workflow dispatched.

## Test it yourself
1. Install PostgreSQL as in the lane brief; `mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker`.
2. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/tasks-survive-today.test.ts` (about 7 minutes). The `#` lines print what the person sees: "This review has expired"; "Counter sale: take payment was started by you … Done: … Still to do: …"; another person's "Only another person can finish it"; then "killed after write N of 11 …: finished, one sale" eleven times.
3. In the demo app: open a draft sales order, Counter sale, Review, Confirm; stop the server mid-way (or not); restart; open the order: an "Unfinished task" box with **Finish Counter sale: take payment**. Switch to Manager: the box says who started it and offers no Finish.
4. Controls: `PATH=/tmp/fakebin:$PATH node test/helpers/expected-red.mjs run --manifest test/evidence/TASKS-SURVIVE-1.expected-red.json`.

## Filed
- Not verified: staff (passkey) processes; the payment-apply lost-reply case (ruling 16, read only); a mixed-version fleet; Dismiss of a journal whose Finish is refused for good (it stays on the record page); Node 22.23.5 ran, not the 22.22.2 pin.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"TASKS-SURVIVE-1","base":"8e8f0bb07022d03241095d56b0afeed47feb390b","head":"2dedeeee64e1fb036d12825e58f130434de7dcbf","changedPaths":["apps/api/src/composition-root.ts","apps/web/src/app-server.ts","apps/web/src/message-catalog.ts","apps/web/src/surface-composition.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","db/migrations/0204_task_journal.sql","db/schema.snapshot.json","packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/request-context.ts","packages/postgres-provider/src/task-journal.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/TASKS-SURVIVE-1.expected-red.json","test/evidence/TASKS-SURVIVE-DESIGN-1.expected-red.json","test/helpers/erp-process.ts","test/helpers/order-entry-fixture.ts","test/postgres/tasks-survive-today.test.ts","test/unit/learn-tour.test.ts"],"symbols":[{"path":"apps/web/src/surface-runtime.ts","name":"renderReviewExpired"},{"path":"apps/web/src/surface-composition.ts","name":"resumeTask"},{"path":"apps/web/src/surface-composition.ts","name":"renderTaskJournals"},{"path":"apps/web/src/surface-composition.ts","name":"withTaskCookieToken"},{"path":"apps/web/src/surface-composition.ts","name":"taskCookieName"},{"path":"packages/postgres-provider/src/task-journal.ts","name":"createTaskJournal"},{"path":"packages/postgres-provider/src/request-context.ts","name":"staffSessionHandleParameter"}]}
```
