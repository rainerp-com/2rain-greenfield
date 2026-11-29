# X42 — turn the workflow runner on for a real company

Status: design note (LEAD-I), written against main `f980c37c2`, revised after the Fable design read
(`X42-design-read.result.txt`, verdict CHANGE SHAPE). No code changes yet.

**The problem in one scenario.** A rental company's first live environment gets a workflow:
"when a receipt posts, create a put-away task". Today the receipt posts and nothing happens.
The scheduler that claims the event and runs the workflow only starts in the local demo. The
same applies to booking no-show follow-ups (WORKFLOW-3 facts), the discussion inbox, and the
unmerged X4 date and condition triggers and X2 posting workflows. All of them ride the same poll.

This note lists what keeps the runner off and what remains open from sign-in item 1. It
proposes the smallest set of general blocks that let one company's environment switch the
runner on safely.

Note: X4 (`packet/X4-DATE-TRIGGERS`, `packet/X4-CONDITION-TRIGGERS`) and X2
(`packet/X2-POSTING-WORKFLOWS`) are **not on main**. They add their work inside
`PostgresWorkflowWorker.poll` and take migrations 0086-0088 on their branches. The authority
gates below cover them unchanged. The cut-over does **not**: X4's date and condition triggers are
registrations, not outbox or occurrence rows, so X4 must state its own enablement boundary
before it merges on top of S4 (read finding 11).

## 1. What keeps the runner off today

| # | Gate | Evidence |
|---|---|---|
| G1 | The composition root starts the scheduler only when `identityMode === 'LOCAL_DEMO'`. | `apps/api/src/composition-root.ts:255-263` |
| G2 | Only the demo entry reads the env switch `NORTH_STAR_WORKFLOW_SCHEDULER=on`. It also needs two role-checked URLs (`north_star_workflow_worker`, `north_star_runtime`). | `apps/api/src/main.ts:61,70`; `packages/postgres-provider/src/workflow-worker.ts:164-195` |
| G3 | The staff entry has no worker mode. Its modes are `decisions`, `activate`, `bootstrap`, `recover-owner`, `erp` and `identity`. It refuses the demo identity. | `apps/api/src/staff-main.ts:27,28,48,95,115` |
| G4 | The pilot ERP composition starts no scheduler and passes no `workflowApprovals` route. The demo route is at composition-root.ts:326. | `apps/api/src/pilot-composition-root.ts:35-141` (server options at 111-135) |
| G5 | In pilot store mode the database revokes `workflow_decide_approval` from the runtime. Nothing replaces it. At boot the pilot checks that neither the runtime nor the worker can run it. | `db/migrations/0058_address_connector_authority.sql:34` (0055:258 earlier); `apps/api/src/staff-protocol.ts:37-70` |
| G6 | Store mode is one row per database (`demo` or `pilot`), set by the installer. | `db/migrations/0047_staff_session_integrity.sql:2-18` |
| G7 | No product writer gives the automation actor any role. Memberships and permission grants are written only by staff bootstrap (`staff-owner`, which has no application permissions) and by `provisionLocalDemoAuthorization`. The runtime has SELECT only. | `apps/api/src/staff-identity.ts:330-345`; `packages/postgres-provider/src/composed-application-runtime.ts:1393-1445`; `db/migrations/0025_current_authorization.sql:158-161`; tests grant it by hand: `apps/web/test/browser/customize-inspection.composed-application.spec.ts:570-582` |
| G8 | Doctrine: "Enable it only in the local demo until sign-in closes item 1" (ADR-0073 authority boundaries). "Pilot scheduling stays closed" (SIGNIN-1). The same rule appears in MIGRATION-RULE rule 20. | `docs/decisions/ADR-0073-workflow-isolate-and-authority.md:41-43`; `docs/execution/packets/SIGNIN-1.md:9`; ADR-0081 `:235-237` |

Not a gate, but it matters for the switch: `platform.workflow_environment_ids()` returns
**every environment of every tenant**. No enablement exists in the database
(`db/migrations/0036_workflow_substrate.sql:298-306`, used at `workflow-consumer.ts:200`).

## 2. Sign-in item 1: what slices 1 and 2a closed and what is still open

| Filed finding (archive rows 25, 27, 28) | State on main | Evidence |
|---|---|---|
| Release approval fabrication (row 28, first half) | **Closed in pilot.** The runtime cannot INSERT `release_approvals`. Only the activation verifier writes it, and a trigger binds each approval to a consumed staff proof. | 0058:28-40; `staff_bind_approval` 0055:294-312; `test/postgres/application-grants-by-mode.tsv` (pilot rows) |
| Activation verification fabrication (row 28, second half) | **Closed in pilot.** Verification, swap and outcome inserts belong to the verifier (consumed by `staff_consume_decision`, run by `staff-main decisions/activate`). The workflow watermark reads `approver_id` and `approver_grants` from that staff-bound approval. | 0055:214-239; `apps/api/src/staff-decisions.ts`; `db/migrations/0070_record_creation_occurrences.sql:337-390` |
| Workflow Retry | **Closed in pilot.** A SUSPENDED→RUNNABLE move needs a `retry` proof consumed in the same transaction. | `db/migrations/0064_staff_decision_corrections.sql:42-55` |
| **Workflow approve/decline (Tier B human decision, row 27)** | **Shut but not solved, so still OPEN.** Fabrication is gone: the runtime lost EXECUTE and the worker cannot UPDATE decisions (0038:158-161). But `decision_kind` admits only `release`, `customize` and `retry` (0055:17), `staff-decisions.ts:30-41` has no workflow kind, and the pilot has no worklist. In pilot, a run that calls `requestApproval` **waits forever**. ADR-0081 lists the kind ("Workflow approve or decline", ADR-0081:179) and says dispatch must recheck the person on the consumed proof (:172-173). Today the decider is checked only when deciding (0043:151-190). Replay treats the decision row as the approval (`workflow-execution.ts:1060-1075,1139-1147`). The approved call then dispatches under the automation actor plus the *activation* approver (`workflow-gateway.ts:120-122`), never under the person who approved the plan. On main, approval adds a gate on O0 creates; it does not widen to Tier B (`:289-306`). | as cited |
| Provider connection / outward-send confirmation (CONNECT-1, row 25) | **Open, and not this gate.** This is SIGNIN-1 slice 2b as written (`SIGNIN-1.md:13-15`), which is **X16 outward messaging**, a later packet. | |

The archive rows 27 and 28 are still marked FILED. Row 28's evidence is in place, but
ADR-0081:235 closes "the two filed findings" together, so both close in S5, the slice that turns the runner on. **The gap list's "SIGNIN-1 s2b" name for
X42 is wrong.** The runner gate is the unbuilt workflow decision kind plus sections 3-4.
Slice 2b stays provider enablement and sends (X16).

Under staff identity, can the runtime still write a Tier B approval or a release approval
without a consumed proof? **No** in a pilot-mode store. Both paths are revoked and checked at
boot. **Yes** in a demo-mode store, by design.

## 3. Run-as: who the runner acts as

- **The actor.** Each workflow runs as an automation principal derived from (tenant,
  environment, workflowId) (`packages/postgres-provider/src/workflow-admission.ts:85-99`). It
  is stored on the definition (`:156-180`) and entered with no session
  (`workflow-execution.ts:1257-1267`). Its actor kind is `AUTOMATION`
  (`workflow-gateway.ts:197-205`). It can never be a decider (0055:121).
- **How R3 is bounded.** Each effect needs ALLOW from both the automation principal's live
  grants and the release approver's grants frozen at activation, for the run's company
  (`workflow-gateway.ts:139-195`, company check at :172-176). A payload naming another company
  is refused (`:309-312`). Unattended writes are limited to O0 `createRecordEffect` with
  verified Tier A proof (`:289-306`).
- **Two holes in that bound (read finding 6).** (a) The principal outlives its code. A later
  release can change the body and narrow `grants` under the same workflowId, and the old,
  wider role would still apply. (b) The gateway never intersects the call with the
  definition's declared `run.grants`. Those grants are only used to build the SDK
  (`workflow-execution.ts:700-720`) and the approval worklist (0043:~118).
- **Under staff identity both sides are empty.** No product code gives the automation actor a
  membership (G7). Staff hold `staff-owner`, which has no application permissions, and no
  product writer grants business roles. Policy reads memberships → roles → permission grants
  (`current-policy.ts:270-300`), and the pilot tests insert staff roles with raw SQL
  (`test/postgres/staff-signin.test.ts:665-684`). So `approver_grants` is empty and every
  effect would be DENY. The ERP itself is blocked the same way.
- **What is demo-shaped.** `registerBookingDueWork` and `registerDiscussionInboxWork` use **no
  demo cookies**. They run as the worker database role with no principal
  (`booking-capability-executor.ts:306-315`, `personal-inbox.ts:17-30`). The demo cookies are
  in the seed (composition-root.ts:190-192) and in the address worker (:265-286), which
  belongs to X16. The demo-shaped part of run-as is that only the demo helper can grant a role.

## 4. Isolation

- **Tenant and environment.** Each worker transaction asserts the worker login with no
  BYPASSRLS (`workflow-consumer.ts:561-569`) and sets its scope from the enumeration
  (`:527-541`). FORCE RLS keys on that scope (0036:221-241). But **the worker sets its own
  scope GUC**, so `workflow_environment_ids()` is advisory. Enablement must therefore be
  checked inside the claim and dispatch transactions, not in the enumeration (read finding 4).
- **Company.** It comes from the source event and is checked on every request (section 3).
- **Booking sweep.** `booking_sweep_due(16)` is SECURITY DEFINER across every tenant
  (0050:544-548). Its first pass also finalizes every overdue hold and confirmed booking
  (0059:103-125). No sweep runs in pilot today, so the first start would write months of
  no-show facts in new transactions.
- **A6 Option A is not built.** The live guest runs in a worker thread of the credentialed
  process (`workflow-isolate.ts:3,54-60`). The patch policy's owner and deputy are blank
  (`docs/operations/engine-patch-policy.md:5,22`). ADR-0073:823-829 makes both a hard gate.
  The isolate already returns one outcome message per step (`workflow-isolate.ts:78-116`), so
  the change is `Worker` → a launcher-started child process with the same protocol.

## 5. Blockers vs hardening

| Item | Turn-on blocker? | Why |
|---|---|---|
| Backlog at turn-on, for every source kind (receipt, created, transitioned, engineFact) | **Blocker** (stale mass effects) | The receipt scan starts at `FIRST_UUID` (`workflow-consumer.ts:250-255`). Occurrences are claimed while unresolved, in random-UUID order (0070:18, 0077:151-217). Engine facts carry no `writer_xid` (0077:22,33). |
| First booking sweep after a long gap | **Blocker** | Section 4: every overdue booking becomes a fresh fact and starts a follow-up. |
| Enablement checked inside claim and dispatch, per company | **Blocker** | Section 4 |
| Workflow approve/decline proof, with the full decider predicate rechecked at dispatch | **Blocker** for approval workflows | Section 2; 0043:100-146 |
| Staff and automation grants, with the grant authority rule and the actor role bound to the definition | **Blocker** | Section 3 |
| What a paused run does at disable and re-enable | **Blocker** (a months-late effect) | RUNNABLE/WAITING runs and `workflow_resume_capacity` (`workflow-consumer.ts:227`) would resume. |
| A6 child process, launcher and named owner/deputy; the worker starts only after A6 | **Blocker** (ADR hard gate) | Section 4 |
| Deploy order: worker with or before writers; staff roles before the first workflow release is approved; booking sweep caught up before the runner | **Blocker as runbook lines** | FIRST-TENANT-OWED rows 10, 18. `approver_grants` is frozen at activation (0070:337-390). |
| Fact `causation_id` NULL | Not for turn-on; a blocker with X2's capability writers | Main admits only unattended O0 create. |
| Occurrence pruning; timer-value ruling; X4 attribution and N3 | Hardening or first-tenant rows | Pruning: writers create rows whether or not the runner is on. The other items fail closed or only delay. |

## 6. Proposal

**General blocks (rules 16/17).**
- **(a) A staff decision-kind registry.** It maps each kind to its terms reader, apply
  function, scope rule and allowed outcomes. This replaces the three hard-coded lists
  (0055:17,129; `staff-decisions.ts:30-41`). Workflow decisions, grants, enablement and X16's
  send kind can then land independently.
- **(b) A background-executor enablement.** Append-only rows keyed by (environment, executor
  kind, company), each with its own materialized cut-over. Executors check it inside their
  claim and dispatch transactions.
- **(c) A proof-consumed, versioned membership writer.** It gives any principal kind a role in
  a company.

Three businesses:
- rentals: a return-due reminder;
- handyman and appliance repair: a booking no-show follow-up;
- distribution: a posted receipt creates a put-away task.

**Narrow on purpose:** only the `workflow-runner` and `booking-sweep` executor kinds ship,
unattended effects stay O0 create, there is no catch-up replay, and there is no staff screen
for grants beyond the identity-origin review page.

### The rules each slice implements

- **Cut-over (read findings 1-3).** It reuses the materialized boundary that activation
  already uses (0036:366-378: "this statement's snapshot is the activation boundary").
  - The enable decision runs for (environment, `workflow-runner`, company). Under the
    per-scope claim advisory lock (`workflow-consumer.ts:219`), it inserts `BEFORE_ENABLEMENT`
    dispositions for every unresolved source of that company and every kind: receipts into
    `workflow_event_occurrences`, and created, transitioned and engineFact rows into
    `workflow_record_dispositions` (0070:142-154).
  - This needs no xid column. It works across a restore and handles NULLs.
  - Each company's row is separate, so enabling B never moves A's cut-over.
  - **Sweep staleness.** Runner enable for a company is refused unless that environment's
    `booking-sweep` is enabled and has no overdue commitment left. The backlog facts then
    already exist and are materialized as skips. Disabling the sweep is refused while any
    runner is enabled in the environment.
  - This replaces the read's "due time before enable" rule. That rule would need a new
    effective-instant column on fact occurrences, and the ordering gives the same result with
    none.
- **Disable and re-enable (read finding 11).**
  - Disable needs an owner session and is audited. Stopping is like Cancel (ADR-0081:195-196).
  - In the same transaction, disable suspends every non-terminal run of that company with the
    reason `runner-disabled`, voids pending approvals (STALE) and discards deferred starts with
    an audit row.
  - Re-enable is a new row with a new materialized cut-over, so the gap is skipped, not
    resumed. Each suspended run needs the existing Retry proof.
  - The skips are listed in the worklist, so a missed effect is visible.
- **Grant authority (read findings 5-7).**
  - Only an unscoped, release-approver-eligible staff member may consume a `grant` proof.
    Grantor ≠ grantee: self-grant exists only in the bootstrap and recover-owner ceremonies.
  - Role contents are append-only per role version, and a membership pins the version, so
    editing a role never widens its holders.
  - An automation membership also pins the workflow definition digest (0077:101-115).
    Dispatch requires the live membership's digest to equal the run's definition digest. The
    gateway intersects the call id with `run.grants`.
  - **A release never grants anything implicitly.** The exact (automation principal,
    permissions, company, digest) rows are bound into the release-approval terms. The
    activation swap writes them, so an approved but never-activated release grants nothing.
    For companies enabled later, the enable decision's terms carry the rows for the current
    definitions.
- **Decider (read finding 8).**
  - The workflow kind's predicate is the existing worklist predicate: the operation's
    permission in that company, the semantic-operation boundary grant, release-approver
    eligibility, and no excluded role (0043:100-146). The generic
    `staff_require_decision_authority` check is not enough.
  - The predicate is evaluated at review, at issue, at consume and at dispatch.
  - In pilot, `workflow_pending_approvals` gains `staff_proof_id`, bound by a trigger in the
    same way as `staff_bind_approval` (0055:294-312).
  - Dispatch loads the decider from that row inside the effect transaction, at the actor's
    policy version (gateway :186-190 pattern).

### Slices: one Codex lane each, all Critical

Each slice takes top+1 migration on its own branch at writing (0087 off today's main; X2 and
X4 hold 0086-0088 on theirs) and is renumbered at merge.

| Slice | Scope and files | Controls | Must refuse |
|---|---|---|---|
| **S0 Decision-kind registry** (0087) | Registry table plus the generic terms, consume and scope dispatch. Migrate release, customize and retry onto it unchanged. Files: migration, `apps/api/src/staff-decisions.ts`, the identity-origin confirmation page, `application-grants-by-mode.tsv`. | Existing 2a regressions pass unchanged. An unregistered kind is refused. | A kind or outcome missing from the registry; a registry write by runtime, worker or identity. |
| **S1 Workflow decision** (0087 on its branch) | `workflow` kind: approve and decline, company NOT NULL. Terms cover plan, arguments, run, occurrence, cursor, company, root and fence. Adds the decider predicate (rules above), `staff_proof_id` with its bind trigger, a dispatch-time decider recheck in `workflow-gateway.ts`, and a read-only pilot worklist (`pilot-composition-root.ts`). | Digest, fence, single-use or company check removed: red. Replay refused. An automation principal or a person without the operation's permission is refused. Decider's permission revoked between decision and dispatch: DENY. | Approval without a consumed proof in pilot; a decider outside the run's company. |
| **S2 Membership writer** (0087 on its branch) | `grant` and `revoke` kinds. Versioned roles; memberships pin the role version and, for automation, the definition digest. Release-approval terms carry the exact automation rows, written at the swap. The gateway intersects with `run.grants` and checks the digest. Files: migration, staff-decisions, `workflow-gateway.ts`, release terms in 0055's successor. | Self-grant refused. A role edited after a grant leaves the holder unchanged. Release 2 narrows grants: the removed operation is DENY despite release 1's role. Company B effect with only an A grant: DENY. A direct INSERT into roles, grants or memberships by runtime or worker: refused. | Grants from an approved but unactivated release; grantor = grantee; a membership with no pinned version. |
| **S3 Executor enablement** (0087 on its branch) | `enable` and `disable` kinds keyed by (environment, kind, company). A definer predicate taken FOR SHARE in the receipt claim, `claimRecordCreations`, `workflow_resume_capacity`, the inbox claim and the effect lock. Materialized cut-over; disable suspends runs (rules above). `booking_sweep_due` is scoped per environment under the `booking-sweep` kind. | Worker sets a non-enabled scope or company itself and claims: nothing starts. Cut-over once per source kind (receipt, created, transitioned, engineFact). Enable B does not skip A's unclaimed event. Disable with a WAITING approved run, then re-enable: no effect without Retry. Runner enable refused while the sweep has overdue work. | Enable without a proof; sweep disable while a runner is on; a direct enablement INSERT. |
| **S4 A6 Option A** (no migration) | `workflow-isolate.ts` forks through a small root-owned launcher (`setpriv --reuid=<per-tenant guest uid> --no-new-privs --clear-groups`, allowed by one exact sudoers line). The parent holds no capability. Each child has an empty env, `PR_SET_DUMPABLE 0`, `/proc` mounted `hidepid=2`, and only stdio plus IPC fds. One child per step, never reused. Operations note; the owner names the owner and deputy. | Env passthrough restored: red. The child cannot read the key file, the repo or `.env`. No fd beyond stdio and IPC. It cannot signal or read a sibling tenant's child. | A thread isolate in a pilot store; a shared uid across tenants. |
| **S5 Production worker** (no migration) | `staff-main workflows` mode: its own process, `assertPilotDatabase` for the worker and runtime roles, `startWorkflowScheduler`. A startup self-test proves the isolate is a forked child with a different uid. The demo entry with the switch on refuses a pilot store (`main.ts:61`, `composed-application-runtime.ts:341`). Runbook: worker before writers; staff roles before the first workflow release is approved; sweep caught up before the runner. Amends ADR-0073:41-43, SIGNIN-1.md:9 and ADR-0081:235-237 (advisor check first) and closes archive rows 27 and 28. | Refuses a demo store, a BYPASSRLS role, or a failed isolate self-test. The demo entry refuses a pilot store. | Starting before S1-S4 are on main. |

**Order:** S0 and S4 start in parallel. S1 and S2 follow S0 and run in parallel. S3 follows
S2, because enable terms carry automation grant rows. S5 comes last and is gated on S1-S4.
Each intermediate state fails closed. The only unsafe order, the worker before the isolate,
is refused by S5's self-test.

### Rejected options

- **G1 opened for `VERIFIED_EXTERNAL`.** Rejected: no approval path, no grants, no cut-over.
- **An env var as the switch.** Rejected: not audited, not per company, and not enforced in
  the database.
- **The scheduler inside `erp`.** Rejected: it breaks ADR-0081's process split and A6.
- **Running as the release approver.** Rejected: a fabricated actor whose authority leaves with
  the person.
- **Stored-snapshot (xid) cut-over.** Rejected: NULL for engine facts, wrong after a restore,
  and a second boundary mechanism.
- **One cut-over per environment.** Rejected: enabling B skips A's events.
- **Implicit release grants.** Rejected: unreviewed authority.
- **Catch-up replay.** Rejected: stale mass effects.
- **A parent holding CAP_SETUID, or one shared guest uid.** Rejected: ambient authority and
  cross-tenant reach.
- **Booking sweep outside the block.** Rejected: it contradicts the block, and the sweep is
  cross-tenant.
- **SIGNIN-1 slice 2b as this gate.** Rejected: 2b is X16.

### Recommended choices (owner accepts recommendations)

- **Enable and grant:** unscoped, release-approver-eligible staff only.
- **Disable and revoke:** an owner session, audited.
- **Backlog and re-enable gap:** audited skips.
- **Paused runs:** suspended, then resumed only by Retry.
- **Booking sweep:** enabled at provisioning, under the block.
- **Isolate:** launcher with a per-tenant uid.

**Owed before first tenant beyond X42:** a staff screen for grants, X4's own trigger cut-over
boundary, X2's causationId and capability executors in the worker composition, and
occurrence pruning.

## 7. Read findings applied

| Read finding | Where |
|---|---|
| 1 Engine facts and first sweep | §5; §6 Cut-over (sweep ordering, with the reason for preferring it); S3 |
| 2 Xid not restore-safe | §6 Cut-over (materialized boundary); Rejected |
| 3 Per-company cut-over | §6 general block (b), Cut-over; S3 control |
| 4 Enforce in claim and dispatch | §4; S3 |
| 5 No unreviewed release grant | §6 Grant authority; S2 |
| 6 Role bound to the definition | §3; §6 Grant authority; S2 control |
| 7 Who may grant | §6 Grant authority; S2 |
| 8 Decider predicate, decline, company | §6 Decider; S1 |
| 9 Worker after A6 | S5 self-test and order |
| 10 Launcher, per-tenant uid | S4; Rejected |
| 11 Disable semantics; X4 boundary | §6 Disable; intro note; Owed |
| 12 Sweep as an executor kind | §4; S3 |
| 13 Kind registry | §6 block (a); S0 |
| 14 Doctrine amendments | S5 |
