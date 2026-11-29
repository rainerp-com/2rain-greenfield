# X42 — turn the workflow runner on for a real company

Status: design note (LEAD-I), written against main `f980c37c2`. No code changes yet.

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
`PostgresWorkflowWorker.poll` and take migrations 0086-0088 on their branches, so each gate
below covers them unchanged.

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
ADR-0081:235 closes "the two filed findings" together, so both close when S1 lands. **The gap list's "SIGNIN-1 s2b" name for
X42 is wrong.** The runner gate is the unbuilt workflow decision kind plus sections 3-4.
Slice 2b stays provider enablement and sends (X16).

Under staff identity, can the runtime still write a Tier B approval or a release approval
without a consumed proof? **No** in a pilot-mode store. Both paths are revoked and checked at
boot. **Yes** in a demo-mode store, by design.

## 3. Run-as: who the runner acts as

- **The actor.** Each workflow runs as an automation principal derived from
  (tenant, environment, workflowId) (`packages/postgres-provider/src/workflow-admission.ts:85-99`).
  It is stored on the definition (`:156-180`) and entered with no session
  (`workflow-execution.ts:1257-1267`). Its actor kind is `AUTOMATION` (`workflow-gateway.ts:197-205`).
  It can never be a decider (`staff_require_decision_authority`, 0055:121).
- **How R3 is bounded.** Each effect needs ALLOW from **both** the automation principal's live
  grants and the release approver's grants frozen at activation, for the same company. The
  run's company must also match every company in the request (`workflow-gateway.ts:139-195`, company check at :172-176).
  A payload that names another company is refused (`:309-312`). Unattended writes are
  limited to O0 `createRecordEffect` with verified Tier A proof (`:289-306`).
- **Under staff identity this fails closed, on both sides.** Nothing gives the automation
  principal a membership (G7). Staff accounts hold `staff-owner`, which has no application
  permissions, and no product writer grants business roles. Policy reads
  memberships → roles → permission grants (`current-policy.ts:270-300`). The pilot tests
  grant staff business roles by raw admin SQL (`test/postgres/staff-signin.test.ts:665-684`).
  So `approver_grants` is empty, and the intersection needs ALLOW from both sides
  (`workflow-gateway.ts:144-155,181-193`). Every effect would be DENY. That is safe but
  useless, and the same gap stops staff from using the ERP itself.
- **Demo-shaped pieces.** The brief's premise does not hold:
  `registerBookingDueWork` and `registerDiscussionInboxWork` use **no demo cookies**. They run
  under the worker database role with no principal (`booking-capability-executor.ts:306-315`,
  `personal-inbox.ts:17-30`). The demo cookies are in the seed (composition-root.ts:190-192)
  and in the address worker (:265-286). The address worker is connector work and belongs to X16.
  The demo-shaped part of run-as is that **only the demo helper can grant the actor a role**.
  It must become a governed, per-company grant.

## 4. Isolation

- **Tenant and environment.** Each worker transaction asserts the worker login with no
  BYPASSRLS (`workflow-consumer.ts:561-569`). It sets the scope from the enumerated
  (tenant, environment), never from a payload (`:527-541`). All workflow tables use FORCE RLS
  on that scope (0036:221-241). The scope GUC is set by the worker itself, so a compromised
  worker session is in ADR-0073's threat model: its state is untrusted. Effects go through the
  runtime gateways under the actor's context.
- **Company.** Discussed in section 3. The company comes from the source event's
  `legalEntityId`, checked against every request.
- **Gaps for production.** (a) Enumeration covers all environments. In a dedicated pilot
  store this is one realm, but any staging environment there would run too. (b)
  `booking_sweep_due(16)` is SECURITY DEFINER over every tenant (0050:544-561). That causes
  cross-tenant head-of-line delay, which is hardening in a one-realm store.
- **A6 Option A is NOT built.** The live guest still runs in a worker thread of the
  credentialed process (`workflow-isolate.ts:3,54-60`). Draft-time compile already uses the
  forked sandbox with an allowlisted environment (`packages/customization/src/sandbox.ts:152,240-250`),
  but the OS-user boundary is not built there either. The patch policy's owner and deputy line is blank
  (`docs/operations/engine-patch-policy.md:5,22`). ADR-0073:823-829 calls both a hard gate
  before the first real tenant activates a workflow. **Size:** small to medium. The isolate
  already returns a single outcome message per step (`workflow-isolate.ts:78-116`), so the swap is
  `Worker` → `fork` with `env: {}`, the same message protocol, one child per step with no reuse,
  the same watchdog, and a dedicated OS user. About 300 lines plus tests.

## 5. F5 / FIRST-TENANT-OWED: blockers vs hardening

| Item | Turn-on blocker? | Why |
|---|---|---|
| **Backlog at turn-on** (new, found here) | **Blocker.** A stale mass effect is silent harm. | Each (pointer, fence) receipt scan starts at `FIRST_UUID` (`workflow-consumer.ts:250-255`). Record, transition and fact occurrences are claimed while `NOT resolved`, in random-UUID order (0077:151-217; ids from `gen_random_uuid()`, 0070:18). Turning the runner on months after activation would start a workflow for every event under the active release. **Ids are not commit-ordered, so a cut-over cannot be an id "position".** |
| Tier B approve/decline path | **Blocker** for any workflow that asks for approval | Section 2 |
| Automation actor grants | **Blocker.** Without them nothing runs. Given carelessly, a workflow acts in the wrong company. | Section 3 |
| Staff (approver) business roles | **Blocker.** `approver_grants` is empty, so every effect is DENY. | Section 3; no product writer for `current_policy_permission_grants` |
| A6 child process + named owner/deputy | **Blocker** (ADR hard gate) | Section 4 |
| Mixed-binary deploy order (WF3 s1 rung 55, s1b) | **Blocker as a runbook line.** An old worker resolves occurrences INELIGIBLE for good (a lost effect). | FIRST-TENANT-OWED rows 10, 18. The rule: deploy the worker with or before the writer. |
| Fact `causation_id` NULL (WF3 s1b) | Not for turn-on. It becomes a blocker with X2's admitted capability writers. | Main admits only unattended O0 create (`workflow-gateway.ts:289-306`). No unattended Booking command exists. |
| Occurrence pruning (WF3 s1/s2/s1b, X2 retention) | Not a runner gate (a first-tenant row) | The writers create occurrences whether the runner is on or off. Turning it on does not add growth. |
| Timer-value release ruling | Hardening | Admission refuses those triggers, so this fails closed. |
| X4 same id in two companies, attribution fallback | Hardening | Only the attribution label is wrong. Authority is unaffected. |
| X4 N3 64-row head-of-line, registration pruning | Hardening with an alarm. Ships with X4. | It delays work but loses none. X4 is not on main. |
| Preceding-binary proofs (rule 21c rows) | Separate (F7) | Deploy safety, not runner authority |

## 6. Proposal

**General block (rules 16/17).** A **governed background-executor enablement**: one
append-only, staff-proofed record per (environment, executor kind), with a list of companies
and a cut-over snapshot, enforced in the database. Executors process only enabled scopes and
treat work from before the cut-over as audited skips. The first executor kind is the workflow
runner. The X16 send worker and reminder sweeps use the same block unchanged. The actor grant
is the second general block: a **proof-consumed membership writer** that gives any principal
kind (a staff person or an automation actor) a role in a company. X42 needs both uses. Three businesses:
rentals (return-due reminder), handyman and appliance repair (booking no-show follow-up), and
distribution (receipt posted, then a put-away task).

**What stays narrow:** only the workflow runner kind ships. Unattended effects stay O0 create.
Enable needs a proof. Disable needs only an owner session, because stopping is like Cancel
(ADR-0081:195-196). There is no catch-up replay.

### Slices (one Codex lane each; all Critical; each migration takes top+1 at merge, 0087 on this branch today)

| Slice | What | Migration | Depends on |
|---|---|---|---|
| **S1 Workflow decision proof** | A `workflow` decision kind (approve/decline) and a terms reader covering plan, canonical arguments, run, occurrence, cursor, company, root and fence (ADR-0081:179). It is consumed in `staff_consume_decision`, which writes the decision row with `decided_by` = the proof's person. Dispatch of the approved call also rechecks that person's live authority alongside the actor and activation approver (`workflow-gateway.ts:120-195`). The pilot ERP shows a read-only worklist that hands off to the identity origin. Closes archive rows 27 and 28. | 0087 | — |
| **S2 Governed membership writer** | A `grant` decision kind whose terms are principal, role, company (or unscoped) and the role's exact permission grants. Consumed by the activation verifier, it writes roles, grants and memberships, appends an audit row and bumps the policy epoch. Revoking needs only an owner session. It is used for staff business roles and for the automation actor (role = exactly the definition's declared `grants`, one membership per named company). A release approval in an environment with the runner enabled also grants new workflows to the enabled companies, since the approver already sees them (0055 `staff_release_terms` `workflowDefinitions`). | 0088 | S1 (same consume function) |
| **S3 Enablement + cut-over** | `platform.background_executor_enablements` (append-only) with a `runner` decision kind (enable = proof; disable = owner session, audited). In a pilot store, `workflow_environment_ids()` returns only enabled scopes, and so does the discussion inbox, which uses the same `workerScopes` (`personal-inbox.ts:21`). A demo store is unchanged. **Cut-over = the enable transaction's `pg_current_snapshot()`.** `record_creation_occurrences` already carries `writer_xid` (0070:16), and `trust_outbox` gains a `writer_xid xid8 DEFAULT pg_current_xact_id()`. A row with `pg_visible_in_snapshot(writer_xid, cutover)` is resolved as an audited `BEFORE_ENABLEMENT` skip, never started. Every later enable takes a new snapshot. | 0089 | S2 |
| **S4 Production worker process** | `staff-main workflows` mode, a separate process. It reads `STAFF_WORKFLOW_WORKER_DATABASE_URL` and `STAFF_RUNTIME_DATABASE_URL` and calls `assertPilotDatabase` for both roles. It refuses a demo store. It starts `startWorkflowScheduler` with the existing registrations. A runbook gives the deploy order (worker with or before writers). G1 stays as it is for the demo. | none | S3 |
| **S5 A6 Option A** | A credential-free child per step under a dedicated OS user with no network route. A test proves no credential variables, no key-file read and no database connection. The owner fills in the owner and deputy names. | none | parallel with S1 |

### Expected-red controls (silent harm only)

1. Pilot runtime calling `workflow_decide_approval` is refused (authority).
2. S1 consume with the digest, fence or single-use check removed turns its test red. A replayed proof is refused.
3. A workflow decision by an automation principal or an ineligible person is refused.
4. A direct INSERT into the enablement table by the runtime or worker is refused.
5. The worker enumerates a non-enabled environment (filter removed): red.
6. An occurrence and a receipt committed before the enable snapshot start no run, while one committed after does (snapshot check removed: red).
7. An automation actor's effect in company B with a grant only for company A is DENY (company scope dropped from the membership: red).
8. A grant written without a consumed `grant` proof (direct INSERT by runtime or worker) is refused.
9. The isolate child sees a credential variable or the key file (env passthrough restored): red.
10. `staff-main workflows` on a demo store, or with a BYPASSRLS role: refused.
(The existing payload-company refusal at gateway :309-312 is kept as is.)

### Rejected options

- **Allow `VERIFIED_EXTERNAL` at G1.** Rejected: there is no approval path, no actor grants and no cut-over. Workflows would silently do nothing, or the whole backlog would fire.
- **Use the env var as the switch.** Rejected: it is not audited, not a staff decision and not per environment. The database would still enumerate every environment.
- **Run the scheduler inside the `erp` web process.** Rejected: it breaks ADR-0081's process separation, and A6 wants a credential-light parent.
- **Run as the release approver.** Rejected: that fabricates a human actor, and the authority leaves with the person.
- **Grant the automation actor every company at release approval.** Rejected: it acts in the wrong company.
- **Catch-up replay by default.** Rejected: stale mass effects. A later explicit option is possible.
- **Cut-over by outbox or occurrence id.** Rejected: random UUIDs, not commit-ordered, so the control would certify nothing.
- **Leave staff business roles to a later packet.** Rejected: an empty `approver_grants` makes the runner DENY everything.
- **A6 Option B (keep the thread).** Rejected in ADR-0073 A6.
- **Treat SIGNIN-1 slice 2b as this gate.** Rejected: 2b is X16.

### Recommended choices for open decisions (owner accepts recommendations)

- **Who may enable:** a release-approver-eligible staff member with an unscoped membership, the same rule as release approval.
- **Disable:** an owner session without a proof, audited.
- **Backlog:** skip with an audited disposition.
- **Disable, then re-enable:** the gap is skipped under the new snapshot, with no stale burst. The skips are listed in the worklist so a person can act on any that matter. A missed effect is visible, never silent.
- **Booking sweep:** runs in the pilot worker process regardless of the switch. It is engine work with no guest code and no principal, and the facts it writes are cut over like any other. **Discussion inbox:** follows the switch, because it already uses the runner's enumeration.
- **OS boundary:** `fork` with `uid`/`gid` of a dedicated `northstar-guest` user. The parent keeps only CAP_SETUID/CAP_SETGID, key files are 0600 to the service user, and an owner-match firewall rule drops network for that uid. Container isolation is deferred.
- **Order:** S1 and S5 in parallel, then S2, S3 and S4.

**Owed before first tenant beyond X42:** a staff-facing screen for S2's grants (S2 ships the
writer and the identity-origin review page only), the named owner and deputy, X4 and X2
merged with the hardening rows above, and occurrence pruning (a first-tenant row).
