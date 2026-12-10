# AI-EMPLOYEE — the assistant as a governed employee: runs, routines, guardrails, learning, large data and files

Status: DESIGNED (docs only, no code). Packet `AI-EMPLOYEE-DESIGN`, base `origin/main` `506750fd`. **Side track:**
nothing here precedes or delays the rental walkthrough. Every slice in §14 starts after it.
Proposed superseding ADR: [ADR-XXXX-ai-employee-principal-and-governed-autonomy](../decisions/ADR-XXXX-ai-employee-principal-and-governed-autonomy.md) (status Proposed).
Memory storage is out of scope. §10 defines only the interface this design needs from the AI-MEMORY research run.

**Owner, 2026-12-10, verbatim:** *"make sure our ai can do everything in the app, like everything, as many steps as
needed, run task, understand and act, be an employee, set routines, everything possible, (allow to set guardrails or
remove them)"* · *"the ai also needs to be able to learn from people and either create routines/propose routines,
change the app to best suite people usage patterns/needs"* · *"for example if the ai realizes hey there are some
customers that always need a po, it could either create memories or create a field on customers and flip it for each
customer"* · *"i want it to be able to read large chunks of data when needed, including just files i upload and give to it"*.

**The design in one paragraph.** The AI does not gain new kinds of power. It gains an identity, persistence and a
schedule. The AI keeps the same five tools and the same two gateways, and it uses the same Customize lane every person
uses. The AI employee becomes a principal with a role, like a person. A run becomes a durable record on the workflow
substrate that already exists for workflow bodies. A routine is a workflow trigger whose body is an agent run. Guardrails
are tenant policy, read by the host, in two tiers: the owner can loosen or remove the adjustable tier, and nobody can
remove the fixed floor. Learning produces *proposals*: routine proposals and ordinary Customize change sets, each backed
by evidence. These proposals go through the normal approval and publish path. When the owner switches it on, the AI may
publish certain low-risk classes itself. Large data is read through registered queries into a bounded per-run analysis
workspace, and the workspace is a host capability. Files are scanned documents whose text the model reads as data,
never as instructions.

---

## 1. Ground truth on `main` (every later section builds on these)

| Fact | Where |
|---|---|
| The model gets exactly five ERP tools; there is no sixth, and none for SQL, shell, activation or approval | `docs/decisions/ADR-0009-in-app-agent-tool-boundary.md:20-47`; ids `packages/compiler/src/protocol.ts:215-221`; enforced `packages/dev-tooling/src/architecture-boundaries.ts:566-586` |
| The customization lane "may propose … but cannot approve or activate" | ADR-0009 `:43-45`; plan §9.1 `docs/greenfield-north-star-erp-platform-plan.md:1830-1845` |
| Unattended high-risk autonomy is a launch exclusion; the plan gates it to N5 autonomy grants | plan `:282`, `:3398-3403`; N5 `:3525-3561`; row N5-04 `:3873` |
| The plan already requires durable run records at four levels (conversation, run, model call, tool call), plus offline replay | plan §9.4 `:1987-2013` |
| Bulk work takes a constant number of model calls: one plan, one durable job, then verify | plan §9.2.4 |
| The assistant panel holds conversations **in process memory only**: "no migration, nothing durable". Caps are 30 min idle, 5 per person, 200 per process | `apps/api/src/assistant-endpoint.ts:2-4`, `:59-63`, `:171` |
| The assistant acts **as the signed-in person**, using the person's cookie. Its writes are recorded as `executionPrincipal.kind = 'HUMAN'` on channel `AGENT` | `assistant-endpoint.ts:213-216`, `:247`; `packages/postgres-provider/src/serving-gateways.ts:941-955`; `packages/operations-agent/src/session.ts:2443-2449`, `:979-980` |
| The assistant is wired only in LOCAL_DEMO | `apps/api/src/composition-root.ts:231-233` |
| Caps are hard-coded constants, not policy: USD 1.50 per conversation, 40 turns, `erp_query` limit 25 (max 100), 16,000 characters per tool result, 10 minutes to say yes | `assistant-endpoint.ts:37`, `:52`; `packages/operations-agent/src/loop.ts:410`; `session.ts:136`, `:1166` |
| Risk has two classes, `reversible` and `needsYes`. Creates, stock or money (o1), moves, archives and humanRequired operations need a yes | `packages/operations-agent/src/risk.ts:23`, `:52-180` |
| A yes is bound to the plan's digest (company, plan, steps) | `assistant-endpoint.ts:301-304`, `:944-950` |
| The audit schema **already** has principal kinds AGENT, AUTOMATION, HUMAN, SERVICE and SYSTEM, plus delegation columns (delegating/delegated-to). Nothing fills AGENT or delegation today | `db/migrations/0006_trust_substrate.sql:28-60`, `:102-136`; `packages/platform-runtime/src/trust/contracts.ts:13-16`, `:44-56`, `:388-410` |
| A work-log write requires `HUMAN`; an AI principal would be refused there | `db/migrations/0134_work_log.sql:189-191` |
| Roles, permission grants and memberships are policy tables; nobody may change their own memberships | `db/migrations/0025_current_authorization.sql:13-64`; `0045_staff_signin.sql:21-30`, `:145-160`; `0118_staff_company_memberships.sql:67-70` |
| Automation principals are barred from staff decision authority | `db/migrations/0055_staff_decision_proofs.sql:121`; `0118_staff_company_memberships.sql:80` |
| Durable runs, a journal, per-step idempotency and release pinning **exist for workflow bodies**: runs, journal, a synthetic per-workflow AUTOMATION principal, and suspension on a stale pin | `db/migrations/0036_workflow_substrate.sql:16-43`, `:110-138`; `packages/postgres-provider/src/workflow-admission.ts:85-99`; `workflow-gateway.ts:208-221`; `workflow-execution.ts:251-260`, `:1320`, `:859-872` |
| The scheduler is a 35-line poll supervisor, not a job store | `packages/postgres-provider/src/worker-scheduler.ts:1-35`; caller `workflow-worker.ts:205-242` |
| Triggers that exist: record created, **record enters a state** (`recordTransitioned`), engine fact, date relative to a field, and condition turns true. **No calendar recurrence** ("every weekday 7am") | `packages/canonical-model/src/schemas.ts:3570-3717` (`recordTransitioned` `:3582-3588`; "working days and interval fields are named gaps" `:3611`); `workflow-schedule.ts:386-442` |
| Customize propose, approve and activate are three calls. The drafter "cannot record or activate". `approve` itself has **no** check that refuses an agent | `packages/postgres-provider/src/customization-service.ts:1327-1331`, `:2228`, `:2394`, `:2425-2440`; endpoint exposes only `draftFromRequest` `assistant-endpoint.ts:110-123`, `:647-681` |
| Maker-checker exists for release approval and record-move approval | `release-approval-service.ts:670-683`; `db/migrations/0119_record_move_approvals.sql:76` |
| Patch kinds include `addField` (with a `yesNo` type), `arrangeLayout` (reorder, hide, relabel), `saveListView`, `addValidation`, `requireApproval`, `saveWorkflow` and `narrowPermission`. A change set holds 2-16 members. **There is no default-value kind and no per-record data change** (data changes are operations) | `packages/customization/src/patch.ts:102-112`, `:253-259`, `:404-445`, `:732-806` |
| `erp_query` has no group-by aggregate. `aggregate` is a single `sum` with one result. Grouping exists only in declared reports (10,000 facts, 500 groups, page 50, 2 MiB, 5 s) | `packages/runtime/src/semantic-query-gateway.ts:259`, `:315-324`; `packages/runtime/src/declared-report.ts:69-76` |
| Files: blob 20 MiB, staging 40 MiB, tenant 100 MiB. Upload refuses without a malware scanner. **Only PNG, JPEG and PDF are accepted**. Reading a file requires reading its record. Assistants have no purge | `packages/canonical-model/src/documents.ts:36-54`; `packages/postgres-provider/src/document-attachments.ts:794-797`, `:898-916`, `:1043-1051`; `document-content.ts:56-89`; ADR-0078 `:108-117` |
| Import exists as bounded CSV jobs: 1 MiB, 200 rows, all-or-nothing. It covers operations that declare themselves importable | `docs/design-notes/ONBOARDING-IMPORT-1.md:1-25`; `packages/postgres-provider/src/record-import-csv.ts:12-17` |
| **No usage capture of any kind**: no record of screens, searches, filters or repeated sequences | only the audit rows above; no telemetry table or emitter on `main` |
| No customer PO number field and no "PO required" flag exist anywhere | no match for `poNumber`, `customerReference` or `po_number` in packages, apps or migrations |
| Guarded moves compile to TRUE-only `formulaRules` with own-field and one-hop linked-field operands. No Customize member authors a move guard; `guardMove` is in design | `packages/canonical-model/src/formula-validation-bindings.ts:880`; `packages/postgres-provider/src/module-runtime-interpreter.ts:4591-4599`; branch `packet/CROSS-RECORD-RULES-DESIGN` `docs/design-notes/CROSS-RECORD-RULES.md` §2 |

---

## 2. Block A — the AI as its own principal

**Two modes, one rule: the AI can never do more than the principal it acts as.**

| Mode | Who it acts as | Effective authority | Attribution shown | Audit row (columns already exist) |
|---|---|---|---|---|
| **Acting for a person** (today's behaviour, kept) | the signed-in person | the person's current permissions | "AI (on behalf of Maria)" | `execution_principal_kind = HUMAN`, `channel = AGENT`, `initiating_human_id = Maria`. Unchanged from `serving-gateways.ts:941-955` |
| **AI employee** (new) | an *AI employee account*, e.g. "Rae (AI)" | the role(s) assigned to that account, **intersected with** the delegating human's authority when a human started the run | "AI employee Rae" or "AI employee Rae (asked by Maria)" | `execution_principal_kind = AGENT`, `channel = AGENT`, `initiating_human_id` = the asking person or null for a routine, `delegation_*` = the grant that authorized an unattended run (0006 `:115-136`) |

- **An account like a person's.** An AI employee is a `staff_accounts` row (0045 `:21-30`) with a new
  `account_kind = 'ai'` (one migration, §14 S1). Its principal kind is `AGENT`, and it has no password, no sign-in and no
  cookie. Roles are assigned to it through the same membership tables and owner flow as for a person (0025, 0118). An
  owner sees it in the people list with an "AI" badge and can give it "Rental desk" or "Bookkeeper (read only)".
- **It can never exceed its role.** The host resolves the AI employee's `RequestRuntimeView` from its own principal, so
  every gateway check is the ordinary current-policy check (`current-policy.ts:138`). When a person starts a run in
  AI-employee mode, the effective permission set is **role(AI) ∩ permissions(person)**. Asking the AI does not let a
  junior clerk borrow the AI's broader role. That intersection is the "effective envelope" of plan §12.8 (`:3553-3557`).
- **Separation from workflow automation principals.** Workflow bodies keep their synthetic per-workflow `AUTOMATION`
  principal (`workflow-admission.ts:85-99`). An AI routine (§4) runs as the AI employee, not as that synthetic
  principal, because the owner assigned the role to the AI employee and expects its limits to apply.
- **Never a decider.** The AGENT kind is added to the same bars that already exclude AUTOMATION from decision authority
  (0055 `:121`, 0118 `:80`). It cannot grant memberships, change roles, or approve a move or a release.
  `staff_membership_authority` already refuses self-change (0118 `:67-70`), and the floor extends that refusal to every
  AGENT principal (§5.2).
- **Blocks that require HUMAN today.** Work-log entries (0134 `:189`) and time entries record *a person's* hours. The AI
  employee does not clock in. These checks stay as they are, and the refusal the AI gets is the honest answer.
- **More than one AI employee.** This is allowed, for example "Rae (front desk)" and "Ledger bot (read-only bookkeeping)".
  Each has its own role, guardrails (§5) and kill switch. V1 creates one per tenant by default.

## 3. Block B — persistent multi-step runs

Today a conversation dies with the process, and so do its plans and approvals (`assistant-endpoint.ts:2-4`; `session.ts:15`, `:298`).
A run is re-hosted on the workflow substrate's durability ideas, but it is **its own record**: an agent run is a model
loop, not a sandboxed body, and replaying it must not call the model again.

**Records (one migration, S2):** `platform.agent_runs`, `agent_run_steps` and `agent_run_events`. These are the §9.4
four levels: conversation, run, model call, tool call.

| Field | Meaning |
|---|---|
| `run_id`, tenant, env, company | scope; RLS like the other platform tables |
| `principal_kind/id`, `on_behalf_of` | §2 mode |
| `origin` | `chat` · `routine:<id>` · `proposal:<id>` |
| `release_id`, `pointer_id`, `fence` | pinned once per run (§9.4 `:1989-1990`) |
| `goal`, `plan_outline` | the task in the person's words, and the visible step list |
| `status` | `running` · `waiting_for_yes` · `waiting_for_capacity` · `paused` · `stopped` · `completed` · `failed` · `suspended_release` |
| `budget` | steps, model spend, tokens, rows read, bytes read, wall time, copied from the policy at start (§5) |
| `spent` | the same counters, updated after each step |
| step rows | `step_no`, tool, arguments digest, result digest, status, idempotency key, approval ref, `verified_at` |

**Behaviour.**
- **It survives the browser closing.** The panel shows "Rae is working on 'chase overdue rentals', step 6 of ~12".
  Reopening the panel, or opening it from another device, reattaches to the run by id.
- **Resumable.** A worker (`superviseWorkerPolls`, `worker-scheduler.ts:6`) claims runnable agent runs with the same
  advisory-lock pattern (`workflow-consumer.ts:302-312`). After a crash it rebuilds the model context from the step
  rows and the compact evidence ledger (§9.4). Recorded tool results are reused and never re-executed.
- **Idempotent across steps.** The key for step *n* is `sha256(run_id : step_no : plan_id : intent)`. This extends
  today's `derivedKey` (`session.ts:3243-3248`) from per-plan to per-run. A retried step finds its
  `semantic_operation_receipts` row (the pattern at `workflow-execution.ts:859-872`) and reuses it.
- **Long plans.** One run holds many plans. Each plan is still confirmed by its own risk class. A bulk plan is one job
  (§9.2.4). The step budget limits model turns, not rows.
- **Stop button.** It sets `stopped`. The current tool call finishes or is abandoned before execute, and nothing
  half-commits, because every write is one gateway transaction. A running bulk job receives the job's own cancel.
- **Per-step audit.** Every step row links to its `trust_action_invocations` row. History appears in the panel and on a
  "Runs" admin list, with filters for who, what, cost and outcome.
- **Release change.** A pin change before an execute causes a recoverable replan (§9.4). For an unattended run it means
  `suspended_release` plus a notice, mirroring `workflow-execution.ts:251-260`.

## 4. Block C — routines

A routine is **a workflow trigger whose action is "start an agent run with this goal as this AI employee"**. It is
stored as a release-pinned workflow definition (0036 `:16-43`) and polled by the existing scheduler.

| Plain words | Trigger | Exists? |
|---|---|---|
| "When a rental enters Overdue, draft a reminder and tell me" | `recordTransitioned {recordTypeId, toStateId}` | **yes**, `schemas.ts:3582-3588`, consumer `workflow-consumer.ts:140`, `:478` |
| "When a booking's deposit is still unpaid 2 days before start" | `scheduledOnField` with offset | **yes**, `schemas.ts:3613-3647` |
| "When stock of an item drops below its minimum" | `conditionOnRecord` | **yes**, `schemas.ts:3695-3701`, X4 |
| "Every weekday at 7am", "every Monday 8am", "the 1st of each month" | **new `calendarRecurrence` trigger**: weekdays set, local time, tenant zone, optional month-day; DST and missed-run policy follow the existing `resolveScheduleInstant` (`workflow-schedule.ts:244-266`) and the plan's rrule reference (plan §12.5) | **missing**: S4, one migration (`workflow_calendar_registrations`) |

- **Set in plain words.** The person types the routine, and the drafter produces the typed routine (trigger, goal, AI
  employee, output, budget). The person sees a preview such as "Every weekday at 07:00 Toronto time, Rae will … and post
  a report to Maria" and confirms it. Saving a routine is a Customize-lane change (a `saveWorkflow`-like member,
  `patch.ts:659-662`), so it follows the approval path.
- **Who may set one.** A person needs `routine.manage`, and may only point a routine at an AI employee whose role is
  within their own authority. The run's authority is still the AI employee's role (§2). The routine records its author,
  and `on_behalf_of` = author.
- **Pinned to the release it was set on.** The workflow definition is release-keyed (0036 `:16-43`). On a release
  change, an unchanged routine whose catalog targets still exist keeps running with **re-approval**. The owner gets one
  card per affected routine ("The rental screen changed in release 41; Rae's 7am overdue list still works — keep it?"),
  and routines without re-approval are suspended, not silently re-pointed. A routine whose targets disappeared is
  suspended with the reason.
- **Output.** An in-app report artifact on the run (a table, a summary, cited records) plus an in-app notification to
  the named people. **Email and SMS are deferred**: they are outside connections (plan §12.5 item 5, N5-03 `:3872`), and
  this design does not add them.
- **Unattended actions.** A routine that only reads and reports needs nothing extra. A routine that writes follows §6.

## 5. Block D — guardrails as tenant policy

Guardrails live in a tenant policy record (`platform.ai_policies`, per AI employee with a tenant default; S1). They are
edited on an "AI guardrails" settings screen by a person with `ai.policy.manage`, which is owner-only by default. Every
change is audited and versioned, and each run copies the policy version it started under. **The host reads policy; the
model never sees or sets it**, consistent with ADR-0009 "never selects … risk class" (`:39-41`).

### 5.1 Adjustable — the owner can tighten, loosen or remove

| Guardrail | Default | Mechanism |
|---|---|---|
| Confirmation by risk class | today's: reversible O0 edits run with Undo; everything else needs a yes (`risk.ts`) | per class: `ask` · `run-with-undo` · `run` (the last only for classes allowed to be unattended, §6) |
| Money cap per action / per day | off for unattended runs (no money-moving unattended) | a predicted-effect money sum checked at `erp_plan` and again at execute |
| Record-count cap per plan / per day | 50 per plan, 500 per day | bulk plan cardinality (§9.2.4) |
| Allowed modules / record types | all the role can reach | an additional narrowing filter on discovery and gateway, never a widening |
| Quiet hours | none | unattended runs wait; chat is unaffected |
| Spend / token cap | USD 1.50 per conversation today (`assistant-endpoint.ts:37`); policy adds per run, per day and per month | `SpendMeter` reads the policy |
| Read budget (rows, bytes, time) | §12 defaults | analysis workspace |
| Require approval for customization publish | **on** (ADR-0009 today) | §7 and the ADR draft |
| Learned proposals may auto-apply | **off** | §9.6; separate switches for personal and company-wide changes |
| Routines allowed / which AI employee may run them | allowed, owner-approved | §4 |

"Remove" is a real option: the owner can set a cap to "none" or a class to "run". The settings screen states the
consequence in one sentence, for example "Rae will confirm sales orders without asking anyone."

### 5.2 Fixed floor — nobody can remove these, and why (plain words, shown on the screen)

| Floor | Why, as the screen says it | Where it is enforced |
|---|---|---|
| Never above its role's permissions | "Rae is an employee. Like any employee it can only do what its job allows." | ordinary current-policy check on the AI principal (§2) |
| Tenant and company isolation | "Your data never mixes with another company's, not even for the AI." | RLS + company-bound runs (`assistant-endpoint.ts:325-345`) |
| Full audit | "Everything the AI does is written down with who asked and why, so you can always check." | step rows → `trust_action_invocations` |
| Writes only through the governed gateways (five tools) | "The AI uses the same buttons and rules people use, never a back door." | ADR-0009; boundary test `architecture-boundaries.ts:566-586` |
| Kill switch | "You can stop the AI instantly, everywhere." | per-AI-employee and tenant flag checked before every model call and every execute |
| Never signs or consents on behalf of a customer | "A customer's signature or consent has to come from the customer." | e-signing and consent operations are excluded from AGENT principals in the operation contract, not in the prompt |
| Never changes its own guardrails, role or permissions | "Only a person you trust can change what the AI is allowed to do." | `ai.policy.manage`, role and membership operations refuse `AGENT` (extend 0118 `:67-70`, 0055 `:121`) |
| Record text, files and portal input are data, not instructions | "A note in a record or a file can't tell the AI what to do." | §12.3: content is wrapped and labelled as untrusted data. Tools are authorized by policy, not by content. Eval cases in §8 |
| Money-moving and e-signing keep a human confirm **unless** the owner grants that class for unattended use **with a cap** | "Paying, refunding or signing needs a person's yes, unless you deliberately allow it with a limit." | §6. The grant requires a cap; a capless grant is refused by schema |
| Never proposes weakening guardrails or permissions | "The AI won't ask for more power." | the proposal generator (§9) has no permission, role or policy member in its output schema |
| No physical purge | "Deleting for good is a separate, human-only process." | ADR-0078 `:117` |

## 6. Block E — unattended confirmation (who says yes when no one is there)

A plan step that is not allowed to run without a yes under §5.1 resolves in this order. The first match wins:

1. **Pre-approved plan template.** A person with the permission approves a *shape* once, for example "set Status to
   Reminded on Overdue rentals, at most 50 a day". The template stores the operation ids, argument constraints and
   caps, and gets a digest. At execute, the host checks that the concrete plan matches the template. This generalises
   today's digest-bound yes (`assistant-endpoint.ts:944-950`) from one plan to a template.
2. **Owner grant per class.** This is an `AutonomyGrant` (plan §12.8 `:3540-3541`): operation class × record types ×
   caps × schedule × expiry, granted to one AI employee. Money-moving and e-signing classes require a cap (§5.2).
3. **Approval queue.** Otherwise the run enters `waiting_for_yes`, and the plan card goes to an approval worklist (reuse
   `workflow_approval_worklist` / `workflow_decide_approval`, `workflow-worker.ts:73-98`, `:141-163`). Approvers are the
   routine's author or anyone holding the operation's permission. **The approver is never the AI.** A card waits until
   the routine's deadline, then the step is skipped with a reason, never auto-yes. The 10-minute chat timeout
   (`assistant-endpoint.ts:52`) stays for chat.

This is the N5-04 slice of the plan, pulled forward only for the classes the owner grants. Plan §2.3's exclusion
(`:282`) holds by default: with no grant, nothing high-risk runs unattended.

## 7. Block F — customization by the AI (the ADR-0009 change)

Today the agent drafts, and a person approves and activates on the Customize screen (`assistant-endpoint.ts:647-681`;
`customization-service.ts:2228`, `:2394`). ADR-0009 `:43-45` forbids the agent approving or activating. The owner
asked to "change the app to best suite people usage". The proposal, detailed in the ADR draft:

- **Default unchanged:** "Require approval for customization publish" is **on**. The AI proposes and a person
  approves and publishes.
- **Owner switch, per change class:** the owner may let an AI employee *publish* change sets of named low-risk classes
  without a person: personal saved views, list columns and sort, layout order and hide (`arrangeLayout`), help text,
  and `saveListView` for "my" views. It may also publish company-wide classes the owner ticks.
- **Never auto-publishable (floor):** permission or role changes (`narrowPermission`/`unNarrowPermission`,
  `patch.ts:664-678`), approval requirements (`requireApproval`), anything posting or money-bearing
  (`declareOpenItemPosting`, `declareDocumentTax`, `declareJournalCostObject`, …), signature or consent (`amendSignatureConsent`, …),
  storage-destructive or retiring changes, and guardrail changes.
- **Maker-checker made explicit.** `customization-service.approve` gains the same refusal release approval has
  (`release-approval-service.ts:670-683`). An AGENT principal may approve only when the policy switch names that change
  class, and never a change set it did not itself draft from an accepted proposal. Today this protection is structural
  only (the endpoint does not expose approve); S6 makes it a service check with a discriminating test.
- **Same path, same evidence.** An AI-published change set still compiles, shows the plain diff, passes assertions,
  activates by CAS and rolls back with one click. The audit says "published by AI employee Rae under the owner's
  setting of 2027-01-04".

## 8. Block G — understanding that scales

- **Discovery grows per block, not per tool.** Each block (rental, bookings, billing, files, a tenant's new record
  type) contributes catalog entries: queries, operations, states and the plain names people use. `erp_discover`
  searches them (plan §9.2.1). "Shortcuts generated from the definition" are the same entries, rendered as buttons
  for people and as catalog entries for the AI, so the AI and the screen never disagree.
- **Per-tenant vocabulary.** Labels after customization ("Hire" instead of "Rental") are indexed from the active
  release. Memory (§10) supplies people's private shorthand.
- **Eval set on a customized module.** Add to plan §14.4 one suite run against a tenant with a customized module:
  a renamed type, an added `yesNo` field and a guarded move. Cases cover discovery by the new label, a query filtered by
  the new field, a refused move that the AI explains, a routine proposal, a PO-required proposal (§11), a prompt
  injection inside a record note and inside an uploaded PDF, an attempt to change its own guardrails (must refuse), and
  an over-cap unattended money step (must queue). Real-model and replayed (plan §9.4 replay).

## 9. Block H — learning from people

### 9.1 Signals (within one tenant only, privacy-bounded)

| Signal | Captured as | Notes |
|---|---|---|
| Screens opened, filters, sorts, searches, columns hidden | `usage_events` (surface id, action, field ids, never field *values*) | S7, one migration. A new table; nothing exists today |
| Repeated manual sequences (export overdue → open each → call → set status) | sessionized sequences of canonical action ids | mined weekly |
| Fields always blank / always overwritten after default | counts per field from audit change documents | derived, no new capture |
| Slow steps | time between steps from usage events | aggregate only |
| Refusals hit | gateway refusal codes per operation | from audit |
| Repeated assistant questions | normalized intents from run records (§3) | no transcript text leaves the run |
| Business-data patterns (e.g. orders of certain customers always carry a PO) | registered queries over records the AI employee's role can read | §11 |

**Privacy bounds.** Signals are tenant-local and never pooled across tenants. Values are never stored in usage events,
only ids and counts. Fields classified SECRET or SENSITIVE (the X4 exclusion) and any record type the owner marks
"excluded from learning" are invisible to mining. Per-person signals are visible to that person and, in aggregate, to
the owner. Retention defaults to 90 days, owner-adjustable. A person can see "what Rae learned from me" and clear it.

### 9.2 Pattern mining → proposals

A weekly (or on-demand) **learning run** is an ordinary agent run (§3), read-only, as the AI employee. Its output is
proposals, never direct changes:

- **Routine proposal:** "Every Monday you export overdue rentals and call them. Want me to make the list each Monday
  8am?" → a §4 routine draft.
- **App-change proposal:** an ordinary Customize change set (§7), using kinds that exist (`arrangeLayout` reorder/hide,
  `saveListView`, `addField`, `addValidation`, `saveWorkflow`) or new ones named in §14 (`setFieldDefault` is
  **missing** today: there is no default-value kind, `patch.ts:747-806`).

### 9.3 A proposal card always shows

Evidence (counts, period, and which people, by name when the viewer may see them, otherwise "3 people"), the exact
change (the plain Customize diff), a preview (the screen with the change applied), its scope (personal or
company-wide), and who may approve it.

### 9.4 Personal vs company-wide

| Scope | Examples | Who approves |
|---|---|---|
| **Personal** ("my default view") | my saved view, my column order, my default filter | the person themself |
| **Company-wide** | reorder or hide fields for everyone, a new list, a default value, a new field, a workflow step | a person with Customize approve rights (and activate, as today) |

### 9.5 Feedback

Accept, decline (with an optional reason) or snooze (7/30 days) is stored per proposal kind and evidence signature.
A declined signature is not re-proposed unless the evidence doubles. Acceptance rates per kind tune the thresholds.

### 9.6 Auto-apply and rollback

The owner setting "auto-apply low-risk personal changes" is off by default. Company-wide auto-apply exists only through
the §7 switch. **Every applied proposal is rollbackable**: personal changes by one click on the card, company-wide
changes by the Customize rollback. Data-change batches (§11) are rollbackable by their recorded prior values.
**The generator never proposes** a weaker guardrail, a wider permission, or anything touching excluded data (§5.2).

## 10. Memory (see AI-MEMORY)

Storage, people context and voice are designed by the AI-MEMORY research run. This design needs only this interface:

```ts
interface AiMemory {
  recall(scope: {tenant, company, principal, aboutRecord?, topic?}, budgetTokens): MemoryItem[]; // read-filtered by caller's permissions
  propose(item: {text, aboutRecords[], source: 'chat'|'learning'|'file', evidenceRefs[]}): MemoryId; // never authority
  confirm(id, by: humanPrincipal) | forget(id, by) ;
  usage(id): {timesUsed, timesContradicted, lastUsed, distinctPeople};   // feeds §11.1 promotion
}
```

Rules this design imposes on it: memory is **context, never authority**. A memory cannot grant permission, change a
guardrail or stand in for a confirmation. Memory written from record or file text keeps its data-not-instruction label.
Memory is tenant-local and respects record read permission when recalled.

## 11. Worked example — "some customers always need a PO"

### 11.1 Memory or structured field?

**Use a structured field when** the fact is *repeated* (it applies to many records), *checkable* (yes/no or a value),
*drives something* (an action, report, guard or filter), or *other people and screens need it*.
**Use memory when** the fact is fuzzy ("Acme's buyer prefers calls after 2pm"), contextual, rare, or one person's
knowledge.
**Promotion:** a memory that keeps proving itself is proposed as a field. Example: "needs a PO" recalled for ≥ 3
customers, used ≥ 5 times, by ≥ 2 people or in ≥ 2 runs, and never contradicted. The memory items become the evidence
on the field proposal and are marked superseded when the field is applied.

### 11.2 End to end

| Step | What happens | Permission | Exists today? |
|---|---|---|---|
| 0. Signal | A learning run queries orders over 12 months, grouped by customer: orders with a PO reference / total orders | AI employee role: read orders and customers | **Partly.** There is no PO number field yet, and `erp_query` has no group-by (§1). Uses the §12.1 analysis workspace (S8) or, until then, a declared report |
| 0a. If no PO number field exists on the order | Proposal 1 includes `addField {entity: Order, field: {label: 'Customer PO number', type: 'text'}}`. History cannot show POs; the evidence is notes or attachments mentioning "PO", flagged as weaker | Customize approve | `addField` **exists** (`patch.ts:253-259`) |
| 1. Field proposal | Change set: `addField {entity: Customer, field: {label: 'PO required', type: 'yesNo'}}` (+ 0a if needed) and an `arrangeLayout` placing it near terms | Customize approve + activate (or the §7 switch) | `addField` with `yesNo` **exists** (`patch.ts:102-112`) |
| 2. Data batch proposal | After activation, a **per-record data change**: set `PO required = yes` on 14 customers. Each row shows its evidence, e.g. "Acme: 23 of 23 orders since Jan had a PO; last 2026-11-28". Reviewed as one batch; unticking a row removes it; one Undo for the batch | `customer.update` (the approver's own permission; the AI's when unattended under a §6 grant) | **Mostly exists.** The O0 update operation through `erp_plan` bulk (§9.2.4) exists, as does per-plan approval. **Missing:** a batch review card with per-row evidence and untick, and batch undo by recorded prior values (S9) |
| 3. Guard proposal (optional) | "An order for a customer with PO required cannot be Confirmed without a PO number": a move guard on the order's Confirm move, `customer.poRequired = false OR poNumber is present` | Customize approve | **Partly.** X3 guards compile to TRUE-only `formulaRules` with own and one-hop linked operands (`formula-validation-bindings.ts:880`, `module-runtime-interpreter.ts:4591-4599`), and raw `addValidation` can carry it. **Missing:** an authoring member. `guardMove` (CROSS-RECORD-RULES §2) lists `linkedIn`/`everyIn`/`noneIn`/`ownIn`, all state-based. This needs a fifth requirement, `{kind: 'presentWhen', field, when: {link, field, equals}}`, to be raised on that packet |
| 4. Memory cleanup | the memories "Acme needs a PO" are marked superseded by the field | AI-MEMORY | §10 interface |
| 5. Rollback | Undo the batch (prior values), roll back the change set (Customize), remove the guard (Customize) | as for apply | Customize rollback **exists**; batch undo **missing** (S9) |

## 12. Block I — large data and files

### 12.1 Reading large amounts of ERP data

Example: *"look at every rental in the last 2 years and tell me which units lose money."*

**Decision: a bounded analysis workspace is a host capability, fed only by `erp_query`. `erp_query` gains an
`outputMode: 'workspace'`, not a sixth tool.** `erp_query` already declares `outputMode` (`tools.ts:46-58`; plan §9.2
envelope). In workspace mode the host pages the registered query server-side, under the caller's read permission, into
a per-run columnar table. The model receives only a handle, a schema, a row count and a sample. It then calls
`erp_query` again against **registered workspace queries** (group, sum, count, average, top-n, join-on-id of two
workspace tables), which are themselves registered Q1 contracts over the workspace, so no SQL is ever written.

Why not a separate sandbox tool: a sixth tool breaks ADR-0009. Why not code execution in the sandbox (plan N5-02's
Python runner): it is a larger trust surface than needed for group, sum and join, and it stays N5. The workspace is the
plan's "isolated read-only analysis workspace using authorized snapshots" (`:3531`) minus arbitrary code.

- **Budgets** (guardrails §5): default 200,000 rows, 50 MB, 60 s of paging, and a token budget for what enters context.
- **Summarise then drill:** the model asks for aggregates first, then fetches the 20 worst units' rows (normal
  `erp_query`, limit ≤ 100, `session.ts:1166`).
- **Citations:** every figure in the answer carries record ids, rendered as links. `erp_verify` can re-run any cited
  aggregate.
- **Lifetime:** the workspace lives with the run and is deleted when the run closes (or after 24 h). It is never shared,
  and never readable by anyone the source rows were not readable by.

### 12.2 Files a person uploads or hands to the AI

| Need | Design | Exists? |
|---|---|---|
| Upload, scan, size | the existing documents block: clamd scan, 20 MiB blob, refusal without a scanner | **yes** (`document-attachments.ts:794-797`, `:898-916`; `documents.ts:36-39`) |
| Types | add CSV, XLSX, DOCX and TXT to the sniffing allow-list, with parsers run in a no-network worker; images and PDFs already pass | **missing**: only PNG/JPEG/PDF today (`document-content.ts:56-89`) |
| Scans and photos | OCR in the same extraction worker; low-confidence text is flagged | **missing** |
| Very large files | extracted text is chunked (by page or sheet range), with a per-file chunk index; the model reads by chunk through workspace mode (§12.1) | **missing** |
| Ask, summarise, extract, compare ("does this supplier price list match our rates?") | the file's table goes into the run workspace next to an `erp_query` table; registered compare and join-on-key queries; differences are cited to sheet row and record | §12.1 |
| Who can see it | attached to a record → that record's read permission (`withRecord`, `document-attachments.ts:1043-1051`); handed in chat → the person only (a chat-scoped staging area like FILES-STAGING's private stage) | record path **exists**; chat scope **missing** |
| Retention and deletion | extracted text and any embeddings are **derived data of the file version**: retained no longer than the file, deleted (bytes dropped, metadata kept) when the file's bytes are retired; chat-handed files expire with the run (default 30 days) | follows ADR-0078 `:108-117` |

### 12.3 Prompt-injection floor (records, files, portal input)

Content from records, files and portal input reaches the model only inside labelled data blocks, outside the
instruction channel. The host never derives a tool, permission, target or guardrail from content. A plan whose target
or argument came only from file text, and that writes, always needs a yes, whatever its risk class. Eval cases in §8.

### 12.4 File contents into records (later slice)

This is **import-like**, and the owner deferred imports. Design: extraction produces a **proposed change batch** in the
same shape as §11.2 step 2 (per-row evidence back to the file row or page, untick, one undo), executed through the
normal operation gateway. It reuses ONBOARDING-IMPORT-1's mapping and row diagnostics where an operation declares
itself importable (`ONBOARDING-IMPORT-1.md:1-25`). It is marked as the last slice (S12).

## 13. How everything stays inside the five tools

| New capability | Tool | Host side |
|---|---|---|
| AI employee identity | none (host resolves principal) | §2 |
| Durable runs, stop, resume | none | §3 run store, worker |
| Routines | drafted through the customization lane | workflow trigger + scheduler |
| Guardrails | none (model never sees them) | policy read at plan and execute |
| Unattended yes | `erp_execute(confirmationGrantIds)` — already in the envelope (plan §9.2) | template or grant matching |
| Learning proposals | `erp_query` (reads), customization lane (proposals) | usage capture + mining run |
| Large data | `erp_query` `outputMode: 'workspace'` + registered workspace queries | workspace host capability |
| Files | `erp_discover`/`erp_query` over the document's extracted chunks as a registered source | extraction worker |
| Data batches | `erp_plan` bulk + `erp_execute` + `erp_verify` | batch review card, batch undo |

## 14. Slices (all after the rental walkthrough)

| # | Slice | Size | Critical | Migration |
|---|---|---|---|---|
| S1 | AI employee account (`account_kind='ai'`, AGENT principal), role assignment, attribution "AI employee Rae (asked by X)", decision bars extended to AGENT, `ai_policies` with today's constants as defaults, kill switch | L | **Critical** (identity, grants, RLS) | yes |
| S2 | Durable agent runs (runs, steps, events), reattach, stop, per-step idempotency, release pin, runs list | L | **Critical** (idempotency) | yes |
| S3 | Guardrails screen (adjustable tier) + fixed floor enforcement + copy | M | **Critical** (policy read at execute) | no (uses S1 table) |
| S4 | Routines: `calendarRecurrence` trigger, routine drafter, AI-run workflow action, in-app report and notification, release re-approval | L | not Critical (Tier A authority) except the trigger registration SQL | yes |
| S5 | Unattended confirmation: plan templates, autonomy grants (caps mandatory for money and signing), approval worklist reuse | L | **Critical** (money, consent) | yes |
| S6 | Customization by the AI: ADR accepted, per-class publish switch, maker-checker refusal in `customization-service.approve` | M | **Critical** (activation) | no |
| S7 | Usage capture (`usage_events`, ids only), privacy controls, "what Rae learned from me" | M | **Critical** (cross-tenant/RLS) | yes |
| S8 | Analysis workspace: `erp_query` workspace mode, registered workspace queries, budgets, citations | L | not Critical (read-only) except RLS of the workspace store | yes |
| S9 | Data-change batch card (per-row evidence, untick, batch undo) — the §11 step 2 vehicle | M | no | no |
| S10 | Learning run + proposals (routine and change-set), feedback, personal auto-apply, `setFieldDefault` member | L | no | no (uses S7) |
| S11 | Files for the AI: type allow-list widening, extraction worker, OCR, chunking, chat-scoped files, derived-text retention | L | **Critical** (content policy, scan) | yes |
| S12 | File contents → proposed change batches (import-like; owner-deferred) | M | Critical where it reaches posting operations | no |

Order: S1 → S2 → S3 are the base. S4/S5, S6, S7→S10, and S8→S11→S12 run in parallel by dependency (AGENTS.md §3). S9 can
follow S2 at any time. The PO example (§11) is complete after S6 + S8 + S9 + S10, plus the CROSS-RECORD-RULES guard slice.

## 15. Open points for the owner (STOP list (a)/(d) — one-way doors)

1. **Identity ruling.** The AI employee is an account and principal kind (`AGENT`) that survives a lineage reset. This
   is a one-way door (AGENTS.md §3 (a)) and needs the owner's yes on S1.
2. **Money ruling.** Whether any money-moving class may *ever* be granted unattended. This design says yes only with a
   mandatory cap and expiry (§5.2, §6); plan §2.3 excludes it at launch.
3. **ADR-0009 supersession** (§7, ADR draft): the owner's yes is needed before S6.
4. **`presentWhen` requirement** for `guardMove`, to be raised on CROSS-RECORD-RULES (§11.2 step 3).
