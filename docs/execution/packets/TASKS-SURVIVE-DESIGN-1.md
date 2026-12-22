# TASKS-SURVIVE-DESIGN-1 — a confirmation page and a half-filled Task survive a restart, a deploy and a second process

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/arpabove/arp/actions/runs/50639313586

Design with proof. No product code changed. Base `origin/claude/batch-246b` @ `656114d50`.

## URGENT DEFECT (case c): a Task killed between two writes is half committed and cannot be finished

Proved in `test/postgres/tasks-survive-today.test.ts` subtest c. We used the counter sale: one Confirm, five writes (confirm order, reserve, ship, invoice, take payment). The process was killed while the shipment write waited. **The order stays Released with 3 EA reserved. It has 0 shipments, 0 invoices and 0 payments, and on-hand stock is unchanged.** Opening the sale again answers 422 "Task unavailable" (the Task needs a draft order, and the stored plan and keys died with the process). No ledger row is wrong or doubled. The business operation is half done, though, and the person is not told what committed. A cheque taken at the counter is not recorded.
**Smallest fix** (it is Task step 1 below): before step 0 runs, write the Task's plan, request keys and `next` to the database. On reopen, offer "Finish <task>". That replays steps `0..next-1` by their stored keys (receipts answer them without writing) and runs the rest. Until then, a refusal on a Task with a stored partial result should name what committed.

## What exists today (verified)

- Grants: `SemanticOperationMediationAuthority` (`packages/runtime/src/semantic-operation-gateway.ts:841`) signs claims with `#confirmationKey = randomBytes(32)` (`:846`). Signing is at `:957`; the check is at `:1013-1059` (`timingSafeEqual`, `:1034`). Each process builds its own authority (`capability-operation-executor-factory.ts:112`, `workflow-gateway.ts:352`, default `:1233`).
- Single use today: only grants that carry `grantId` (`:934-942`) and doors with a DB attestation (`platform.inventory_document_grants`, 0099, 15-minute window, `consumed_at`; open-item and ledger attest/consume, 0105). Other grants can be replayed within a release fence and revision, and the receipt is what stops a second write.
- Tasks: `const sessions = new Map<string, TaskSession>()` (`apps/web/src/surface-composition.ts:2898`), with a 1-hour expiry (`:3200`), 500 sessions per process (`:3233`), minted at `:3300-3334`. `TaskSession` is at `:2655-2711`.
- `docs/operations/staff-signin.md` on this base has no sticky-routing sentence. It asks for a shared `STAFF_RATE_KEY_FILE` across replicas (`:26-27`), so more than one replica is an intended set-up.

## Part 1 — proof (two real processes on one database)

A = the fixture's in-process app. B = `test/helpers/erp-process.ts`, a separate Node process on the same database. A restart is SIGKILL plus a fresh process. What the person sees is quoted from the run.

| Case | Result |
|---|---|
| a. Archive reviewed on A, confirmed on B | 422 "Confirmation expired. The operation input or expected revision changed after the preview." **The wording is false**: nothing changed. Party stays at revision 1. The same form on A succeeds. |
| a. Reviewed on B, B restarted, confirmed | Same 422. Party stays at revision 1. |
| b. Confirm committed, answer lost | Same process, same form: replays "Archive complete" (receipt). After a restart: 422 "Confirmation expired", not "already done". Archive is no longer offered. One write (revision 2). |
| a. Task opened on A, continued on B | "Task unavailable. This task is expired, unavailable, or no longer applies to this record." Order stays a draft, nothing written. |
| a. Task opened on B, restarted, continued | Same. Nothing written. |
| b. Counter sale (2 × 12.50) committed, answer lost, pressed again after a restart | "Task unavailable". Reopened: 422 "Task unavailable". Books: 1 shipment, invoice 25.00 with balance 0, payment 25.00, stock −2. **One sale.** |
| c. Killed between writes | See URGENT DEFECT. |

**Can anything post twice?** Not through a restart: every grant door checks the HMAC before the receipt lookup (gateway `:1941`), so a re-pressed page is refused. Each door also has a durable guard:

| Door | Key, where it is made | Durable guard | Re-press after restart | Review again, confirm |
|---|---|---|---|---|
| Issue (bill, invoice, outgoing funds) | page `idempotencyKey` (random, `component-registry.ts:3296/:4172`, kept at `surface-runtime.ts:3894`) | draft-only `openItem.notDraft`; revision UPDATE; `ledger_entries_open_item_key` (0083) | refused (grant) | refused (`recordChanged`) |
| Receive / Take from stock (document) | `grantId` in the grant; transaction id derived from record (`inventory-posting-service.ts:1064`) | 0099 terminal source index; revision | refused | refused |
| Review payment (apply) | `applicationId` minted at review (`surface-runtime.ts:6657`) | revision check at review (`:6700`); receipt | refused, as **503 "unavailable"** | **a reload shows the reduced balances, and a second, deliberately confirmed application posts if the balance allows it**: a hazard, not a silent double (read, not run) |
| Unapply | `grantId` (`:6868`) | receipt | refused | new review on the new state |
| Depreciation run | no web door; derived key | `fixed_asset_depreciations_live` (asset, period), 0191 | n/a | posts only what is still due |
| Customer decision | browser retry key (`contact-http.ts:53`) | `contact_decisions` UNIQUE (request key) and (document version), 0127 | replays from the table | refused |
| Journal entry / document post | page key | `ledger_entries_document_key` (0079); draft state | refused | refused |
| Task steps | `keys` per step, in memory (`surface-composition.ts:3321`) | each step's own state/revision rule | Task unavailable | a new Task gets new keys; the counter sale is refused by applicability **and**, with that forced open, by state (control below) |

**Process memory (part d).** (A) decides authority: the confirmation key (above); `apps/web/src/board.ts:39` board move tickets and cursors (a move is refused on another process); per-process concurrency counters `contact-http.ts:246` and `contact-upload-http.ts:63` (N replicas allow N times the limit); assistant per-person cap `assistant-endpoint.ts:190`. CSRF (`staff-protocol.ts:26`, derived from the session cookie), sign-in sessions, WebAuthn challenges (`platform.staff_ceremonies`) and the attempt limit (`STAFF_RATE_KEY_FILE`) are process-independent. (B) loses a person's work: Task sessions; `document-editor.ts:145` unsaved document drafts; `assistant-endpoint.ts:190` conversations with plans and undo; `address-context.ts:45` address picks (3 minutes). (C) one line: guide tour memory (`app-server.ts:243`), list sort preferences (`workspace-entry.ts:18`), map anchors (`map-page.ts:80`), cursor keys made at load (`declared-report.ts:130`, `timeline-read.ts:41`, `calendar-page.ts:56`, `booking-window.ts:26`; "more" is refused and a refresh mends it), parse and release caches.

## Part 2 — design

### Signing key: three options

| | 1. Shared deployment secret, key id, two live keys | 2. No signature: grant row in the database under RLS | 3. Shared secret plus DB consumption for every grant |
|---|---|---|---|
| Reads the database | nothing | token digests only (sha256); cannot present one | digests only |
| Reads the environment or key file | mints grants for anyone, but still needs that person's session and CSRF to use one | nothing: there is no secret | mints claims; consumption still needs a row |
| Holds the runtime login | can already write under RLS; the grant is moot (same as today) | can insert a grant row through the function, the same power as today's key holder | same |
| Lost or rotated key | rotation with overlap: nothing refused; a lost key refuses every open page | no key; open pages survive any deploy | as 1 |
| Single use | as today (some doors) | **every grant**, consumed with the write | every grant |
| Cost per review | 1 HMAC | 1 INSERT; 1 UPDATE inside the confirm transaction | both |

**Recommendation: option 2.** It distributes and rotates no secret. It makes every grant single-use (stronger than today). It answers a re-press after a lost reply with "already done" instead of "expired". It widens a pattern the kernel already has (0099/0105 attestation rows). Constant time: the token is 32 random bytes, looked up by `sha256(token)` as the primary key. An index lookup on a digest leaks no usable prefix of the token. The claims compared in SQL are not secrets.

### Task steps: options

1. Database row under RLS with an expiry and a size limit (recommended).
2. Stateless: an encrypted, signed Task blob in the page. This needs the shared secret, puts private values in the browser, and cannot store `next` once steps commit. Rejected.
3. Deterministic step keys (uuidv5 of record, action, step, row) and no stored session. This mends a replay but loses typed values and review snapshots, and a second, intended Task on the same record would collide. Kept only as a fallback idea.

Private values (pay rates, bank details): RLS lets only the creating principal in the same tenant and environment read the row (the `north_star.principal_id` setting); no reader role gets SELECT. The row is erased (DELETE) when the Task finishes, is cancelled, or 1 hour after its last touch, by a sweep in the existing workflow scheduler. This is session state, not business data, so the no-hard-delete rule does not apply; the record says so. Values never enter a log: the row is written only through a SECURITY DEFINER function with a jsonb parameter, `ALTER ROLE north_star_runtime SET log_parameter_max_length = 0` and `log_parameter_max_length_on_error = 0`, and no diagnostic prints `state`.

### Must hold (how each is met)

Same claims: the grant row stores tenant, environment, principal, human, staff-session digest (when present), company, release id, content hash, fence, operation, target record, expected revision, input digest, reviewed input and expiry; consumption compares all of them. Single use: the row is consumed in the write transaction, inside `executeIdempotentAcceptedMutation` (`packages/postgres-provider/src/trust/postgres-trust-service.ts:208`), after the receipt lookup. A same-key replay is answered by the receipt; any other request needs an unconsumed row. Nothing confirmed unseen: the reviewed input is stored with the grant, and `reviewedInput` reads it from the row. Expired or foreign: the refusal page says "This review has expired. Review again." and carries the preserved fields into a Review form (`renderConfirmationTransition`, `surface-runtime.ts:7115`, already holds them). This replaces the false "input changed" sentence. One or many processes: no process state remains. No Redis, no new service. Generic: one table for every operation, one for every Task.

### Migration sketch (next free number: 0204; provisional)

```sql
CREATE TABLE platform.confirmation_grants (
  token_digest bytea PRIMARY KEY CHECK (octet_length(token_digest)=32),
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, principal_id uuid NOT NULL,
  session_digest bytea, company_id uuid, release_id uuid NOT NULL, release_content_hash text NOT NULL,
  fence bigint NOT NULL, operation_id text NOT NULL, target_record_id text NOT NULL,
  expected_revision bigint, input_digest text NOT NULL, reviewed_input jsonb,
  single_use_id uuid, issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL, consumed_at timestamptz, consumed_request_key uuid,
  CHECK (octet_length(reviewed_input::text) <= 65536),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id));
CREATE TABLE platform.task_sessions (
  token_digest bytea PRIMARY KEY, tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  principal_id uuid NOT NULL, release_id uuid NOT NULL, fence bigint NOT NULL,
  surface_id text NOT NULL, action_id text NOT NULL, record_id text NOT NULL, record_revision bigint NOT NULL,
  state jsonb NOT NULL CHECK (octet_length(state::text) <= 262144), next_run int NOT NULL DEFAULT 0,
  busy_until timestamptz, touched_at timestamptz NOT NULL DEFAULT clock_timestamp(), expires_at timestamptz NOT NULL);
ALTER TABLE ... ENABLE ROW LEVEL SECURITY; FORCE ROW LEVEL SECURITY;  -- both tables
CREATE POLICY own ON ... USING (tenant_id=current_setting('north_star.tenant_id')::uuid
  AND environment_id=current_setting('north_star.environment_id')::uuid
  AND principal_id=nullif(current_setting('north_star.principal_id',true),'')::uuid);
REVOKE ALL ... FROM PUBLIC; GRANT EXECUTE ON FUNCTION platform.confirmation_grant_issue(...),
  platform.confirmation_grant_consume(...), platform.task_session_put(...), platform.task_session_take(...)
  TO north_star_runtime;  -- no direct table grants; the functions bind principal from the setting
```

`task_session_take` is `SELECT ... FOR UPDATE SKIP LOCKED` plus `busy_until`. It replaces the in-memory `busy` flag, so two processes cannot run one Task at once. The per-principal cap (500 today, per process) becomes a count per principal (50).

### Changed functions

- `semantic-operation-gateway.ts:841-1059`: the authority takes a `ConfirmationGrantStore`. `issueConfirmationGrant` (`:896`), `issueOrdinaryGrant` (`:869`) and `reviewedInput` (`:879`) become async; `#verifiedClaims` (`:1013`) becomes a row lookup; `assertConfirmationGrant` (`:974`, called at `:1941`) returns the row id. Consumption moves into the write transaction.
- Callers made async: `surface-runtime.ts:3473, 4153, 4203, 6679, 6728, 6868, 6912, 9197`; `surface-composition.ts:4012`; `document-editor.ts`, `board.ts`, `measure-page.ts`, `serving-gateways.ts`, `release-verification-service.ts`, `operations-agent/src/session.ts`. Mint-and-use inside one request (agent, measure) may keep an in-request grant that is never rendered.
- `postgres-trust-service.ts:208`: replay first, then `confirmation_grant_consume`, in the same transaction.
- `surface-composition.ts:2898-3366`: `sessions` becomes `TaskSessionStore` (`get`, `put`, `take`, `finish`). Stored state is the plan, keys, `next`, inputs, row inputs, prepared snapshot and receipt. `data` and `results` are rebuilt: `data` is re-read (as the pop-up path already does at `:3341`), and `results` by replaying steps `0..next-1` with their keys.
- `board.ts:39` cursors and tickets: the same store, as a follow-up.

### Tests and controls (to add with the build)

- Flip `test/postgres/tasks-survive-today.test.ts`: cases a and b expect "confirmed once" across A/B and across a restart; b after a restart expects "already done"; c expects "Finish counter sale" to complete shipment, invoice 37.50 and payment 37.50 with stock −3, exactly once.
- Expected-red controls: drop the principal compare in `confirmation_grant_consume` (a foreign person confirms); drop the `consumed_at IS NULL` clause (one grant writes twice); drop the expiry (an expired review confirms); drop the RLS policy on `task_sessions` (another person reads typed values); replay keys not stored (a finished Task's step runs twice).

### Order of work, and moving a running deployment

1. **Task resume row** (the URGENT fix): `task_sessions` plus "Finish <task>". Small; one packet.
2. Honest refusal: "This review has expired. Review again." with the typed values kept. No storage; ships alone.
3. Grant rows (option 2), behind a token prefix (`g2.`). New processes issue `g2.` and still verify the HMAC tokens they themselves issued. Pages drawn by an old process before the deploy are lost once, as at every deploy today; with step 2 the person presses Review again and loses nothing typed. From the next deploy on, no open page is refused.
4. Task sessions fully in the database. While both run, a token is looked up in the store first and then in the in-memory map, so a Task opened just before the deploy on a live process finishes there.
5. Follow-ups: board tickets, document-editor drafts, assistant conversations, per-replica counters.

## Test it yourself

1. Install PostgreSQL as in the lane brief; `mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker`.
2. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/tasks-survive-today.test.ts` (about 2 minutes). Read the `#` lines: each prints what the person sees and the stored amounts.
3. `PATH=/tmp/fakebin:$PATH node test/helpers/expected-red.mjs run --manifest test/evidence/TASKS-SURVIVE-DESIGN-1.expected-red.json`: the counter sale forced open on a committed order still books one sale. The red is the offer.

## Not verified

The payment double-application hazard (read, not run: no demo-app door). The booking `returnsToEntry` reset (`surface-composition.ts:4158`), which mints new keys inside one process. Staff (passkey) processes: the proof uses the demo identity. Node 22.23.5 ran, not the 22.22.2 pin.
