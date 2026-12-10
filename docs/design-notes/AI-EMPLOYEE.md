# AI-EMPLOYEE — the assistant as a governed employee: runs, routines, guardrails, learning, large data and files

Status: DESIGNED, amended. Docs only, no code. Packet `AI-EMPLOYEE-DESIGN`, base `origin/main` `506750fd`.
**Amended 2026-12-10** after the design read ([AI-EMPLOYEE-design-read](../execution/reviews/AI-EMPLOYEE-design-read.md),
verdict BUILD WITH AMENDMENTS). The orchestrator ruling accepts amendments 1-16 and the four §15 rulings, and all
of them are applied below. Each applied amendment is marked *(A n)*.
**Side track:** nothing here precedes or delays the rental walkthrough. Every slice in §14 starts after it.
**Demo-only until sign-in closes:** the assistant is wired only in LOCAL_DEMO (`apps/api/src/composition-root.ts:231-233`),
and the workflow scheduler is off unless `NORTH_STAR_WORKFLOW_SCHEDULER` is set (`packages/postgres-provider/src/workflow-worker.ts:172-176`; ADR-0073 `:42-43`).
Proposed ADR: [ADR-XXXX-ai-employee-principal-and-governed-autonomy](../decisions/ADR-XXXX-ai-employee-principal-and-governed-autonomy.md) (status Proposed).
Memory storage is out of scope. §10 aligns with the AI-MEMORY research run.

**Owner, 2026-12-10, verbatim:**
- *"make sure our ai can do everything in the app, like everything, as many steps as needed, run task, understand and act, be an employee, set routines, everything possible, (allow to set guardrails or remove them)"*
- *"the ai also needs to be able to learn from people and either create routines/propose routines, change the app to best suite people usage patterns/needs"*
- *"for example if the ai realizes hey there are some customers that always need a po, it could either create memories or create a field on customers and flip it for each customer"*
- *"i want it to be able to read large chunks of data when needed, including just files i upload and give to it"*

**The design in one paragraph.** The AI gets no new kind of power. It gets an identity, persistence and a schedule,
and it keeps the same five tools, the same two gateways and the same Customize lane. The AI employee becomes a
principal with a role, held in its own account table. **Its authority is always intersected with a live human:**
the person chatting with it, or the routine's author. Writes that need a human of record carry the approving
human: the person who said yes, or the owner who granted the class. A run is a durable record that reuses the
claim and receipt patterns of the workflow substrate, but not its code. A routine is a new workflow action kind
that starts an agent run. Guardrails are tenant policy in two tiers. The owner can loosen or remove the adjustable
tier, and nobody can remove the fixed floor. The floor is enforced in SQL and in the host, never only in the
prompt. Learning produces *proposals*. These are routine proposals and ordinary Customize change sets, each
backed by evidence, and they go through the normal approval path. Automatic publishing is a human owner's
standing class approval over a closed allow-list; the AI never approves. Large data is read through the accepted
ADR-0091 analysis workspace. Files are scanned documents whose text is data that taints the run, never
instructions.

---

## 1. Ground truth on `main` (every later section builds on these)

| Fact | Where |
|---|---|
| The model gets exactly five ERP tools. There is no sixth, and none for SQL, shell, activation or approval | ADR-0009 `:20-47`; ids `packages/compiler/src/protocol.ts:215-221`; enforced `packages/dev-tooling/src/architecture-boundaries.ts:566-586` |
| The customization lane "may propose … but cannot approve or activate" | ADR-0009 `:43-45`; plan §9.1 `docs/greenfield-north-star-erp-platform-plan.md:1841-1844` |
| Unattended high-risk autonomy is a launch exclusion. The plan says "Before N5 it never happens" | plan `:282`, `:3398-3403`; N5 `:3525-3561`; N5-04 `:3873` |
| The plan already requires durable run records at four levels, plus offline replay | plan §9.4 `:1987-2013` |
| The panel holds conversations **in process memory only**. Plans and approvals are held there too | `apps/api/src/assistant-endpoint.ts:2-4`, `:59-63`, `:171`; `packages/operations-agent/src/session.ts:293` |
| The assistant acts **as the signed-in person**. Its writes are recorded as `HUMAN` on channel `AGENT` | `assistant-endpoint.ts:213-216`, `:245-248`; `packages/postgres-provider/src/serving-gateways.ts:941-955`; `session.ts:2443-2449` |
| Caps are constants, not policy: USD 1.50 per conversation, 40 turns, `erp_query` 25 rows (max 100), 16,000 characters per tool result, 10 minutes to say yes | `assistant-endpoint.ts:37`, `:52`; `packages/operations-agent/src/loop.ts:410`; `session.ts:1166`, `:2690` |
| Risk has two classes, `reversible` and `needsYes`. Reversible edits run at once with Undo | `packages/operations-agent/src/risk.ts:23`, `:45-181`; `session.ts:1895-1898`; `assistant-endpoint.ts:255` |
| The host mints the humanRequired confirmation grant once a plan is approved, so the approval decision is the only real gate | `session.ts:2433-2441` |
| Injection defence today is escaping plus a prompt sentence. The host does not know where an argument came from | `packages/operations-agent/src/tools.ts:124-129`, `:143` |
| The audit schema already has AGENT/AUTOMATION/HUMAN/SERVICE/SYSTEM kinds and delegation columns. Nothing fills AGENT or delegation | `db/migrations/0006_trust_substrate.sql:41-51`, `:102-136`; `packages/platform-runtime/src/trust/contracts.ts:13-16`, `:44-56`, `:388-415` |
| `staff_accounts` requires a 32-byte WebAuthn handle and a recovery contact, and any row can be invited to enrol a passkey. `staff_has_role` joins it | `db/migrations/0045_staff_signin.sql:23-25`, `:32-50`, `:145-150` |
| Memberships carry a bare principal id with no FK to accounts. The role-grant flow resolves its subject from `staff_accounts`, and a non-owner grants only what they hold | `db/migrations/0025_current_authorization.sql:47-60`; `0118_staff_company_memberships.sql:109-122`, `:131-132` |
| Decision bars test "is a workflow automation principal", **not** a principal kind. None mentions AGENT | `0055_staff_decision_proofs.sql:121`; `0118:80`; `0046_workflow_approval_target_scope.sql:135-138` |
| In signed-in mode, proposing and approving a Customize change need a staff session and a passkey proof under 5 minutes. The in-process `approve` approves as a configured service identity | `0055:13-28`, `:294-313`, `:363-377`; `packages/postgres-provider/src/customization-service.ts:2322-2324` |
| Money needs a human of record. The ledger refuses with neither an approving human nor a HUMAN principal, and SQL re-verifies. Card collection and signatures write `HUMAN` literally | `packages/postgres-provider/src/ledger-capability-executor.ts:326-332`; `0074_ledger_books_by_hand.sql:283-300`; `0108_custody_events.sql:317`; `0117_hosted_card_collection.sql:313`, `:358`; `0130_contract_signatures.sql:374`, `:383` |
| Single-use authority is a grant row consumed inside the write transaction | `0108:300-303`; `ledger-capability-executor.ts:317-318` |
| Outward email needs a fresh passkey per send. Unattended sending needs a separate owner ruling | ADR-0088 `:3`, `:23-24` |
| Durable runs, a journal (65 cursors, 16 KiB per entry), per-step idempotency and release pinning exist **for workflow bodies only**. Each workflow gets a synthetic AUTOMATION principal, and calls are refused unless that principal is the context | `0036_workflow_substrate.sql:16-43`, `:65-66`, `:110-145`; `workflow-admission.ts:85-99`; `workflow-gateway.ts:155-221`; `workflow-execution.ts:247-260` |
| Receipts are release-free: primary key (tenant, env, action, key). The workflow replay lookup also filters by principal and release | `0010_semantic_operation_receipt_scope.sql:6-13`; `workflow-execution.ts:859-861` |
| The workflow approval worklist reads the workflow journal and admits only o0 | `0046:120-123`, `:147`; `0070_record_creation_occurrences.sql:538` |
| Triggers: created, **enters state** (`recordTransitioned`), engine fact, date relative to a field, condition. **No calendar recurrence** | `packages/canonical-model/src/schemas.ts:3570-3717` (`:3582-3588`, gap `:3611`); `packages/canonical-model/src/workflow-schedule.ts:244`, `:386` |
| Release approvers already review workflow definitions, and digests are compared before a retry | `0055:50-55`, `:103-105` |
| Patch kinds include `addField` (`yesNo`), `arrangeLayout`, `saveListView`, `addValidation`, `saveWorkflow`, `addLinkedStep`, `extendLifecycle` and others. A change set holds 2-16. **No default-value kind, and no per-record data change** | `packages/customization/src/patch.ts:102-112`, `:253-259`, `:404-445`, `:703`, `:732-806` |
| A staff role with `applicationPermissions: "all"` takes every permission the release declares | `0118:42-46`; `packages/canonical-model/src/normalize.ts:312-315` |
| **ADR-0091 is the accepted N5 analysis workspace**: one snapshot through the query gateway, classification applied, epoch and fence rechecked, at most 4 sources, 20,000 rows, 8 MiB, 5 s. No code yet | ADR-0091 `:3`, `:11`, `:15`, `:19` |
| `erp_query` has one aggregate (`sum`) and a one-value `outputMode` enum. Schemas are declared constant | `packages/runtime/src/semantic-query-gateway.ts:259`, `:317-322`; `tools.ts:3-4`, `:54`; declared reports ADR-0089 |
| Files: 20 MiB blob, scanner required, **PNG/JPEG/PDF only**. Reads require reading the record. No purge for assistants | `packages/canonical-model/src/documents.ts:36-38`; `document-attachments.ts:794-797`, `:1043-1051`; `document-content.ts:63-80`; ADR-0078 `:117` |
| The plan's usage-discovery rules require counsel-reviewed notice and "never for performance evaluation" | plan `:3166-3173` |
| No usage capture, no customer PO field, no "PO required" flag | no telemetry table; no match for `poNumber`/`customerReference`/`po_number` |
| Import is bounded CSV jobs (1 MiB, 200 rows, all-or-nothing) | `docs/design-notes/ONBOARDING-IMPORT-1.md:1-25`; `packages/postgres-provider/src/record-import-csv.ts:12-17` |

---

## 2. Block A — the AI as its own principal

| Mode | Acts as | Effective authority | Shown as | Audit row |
|---|---|---|---|---|
| **Acting for a person** (today, kept) | the signed-in person | the person's live permissions | "AI (on behalf of Maria)" | `HUMAN`, channel `AGENT`, as today (`serving-gateways.ts:941-955`) |
| **AI employee, chat** | AI employee "Rae" | **live role(Rae) ∩ live grants(Maria) ∩ run company** | "AI employee Rae (asked by Maria)" | `execution = AGENT Rae`, `initiating_human = Maria`, `approving_human` = whoever said yes |
| **AI employee, routine** (S4) | AI employee "Rae" | **live role(Rae) ∩ live grants(routine author) ∩ run company**, checked on every gateway call *(A 1)* | "AI employee Rae (routine by Maria)" | `initiating_human = author`, `approving_human` = grantor or queue approver, `delegation_id` = the grant *(F8)* |

- **Own table, not `staff_accounts`** *(A 5)*. `platform.ai_employee_accounts` (tenant, env, principal id, display
  name, status, killed, created_by). Human-only checks fail closed by foreign key, because an AI is not a staff row.
  This avoids the `staff_accounts` passkey handle, invitation and recovery columns (`0045:23-25`, `:32-50`).
  Memberships work as they stand, because they carry a bare principal id (`0025:47-60`). **Cost:** role assignment
  resolves its subject from `staff_accounts` (`0118:131-132`), so assigning a role to an AI needs its own decision
  kind and target reader. These keep the existing ceiling rule: a non-owner grants only what they hold
  (`0118:109-122`).
- **No credential, invitation or recovery path can ever attach** to an AI account. It can never hold
  `staff-owner`, `manageStaff`, release-approver eligibility or any decision authority.
- **Bars keyed on kind** *(A 6)*. Every decision bar is rewritten to "the actor must be a HUMAN staff account". The
  bars are: staff decisions (`0055:121`), memberships (`0118:80`), the approval worklist (`0046:135-138`), release
  approval, record-move approval (`0119:76-77`), Customize propose and approve (`0055:363-377`, `:294-313`),
  autonomy grants, plan templates and guardrail policy. The rule is "never an AGENT or AUTOMATION principal", not
  "never the AI". A second AI employee is never an approver.
- **Kill switch and issuance in SQL** *(F7)*. An AGENT principal can act only when its account is active and not
  killed, a run row exists for the call, and the run's company matches. This mirrors the session-less workflow
  principal tied to a registered row (`0038_workflow_review_fixes.sql:178`). It ships in S1a.
- **S1a acts only with a live human** *(A 15)*: chat in AI-employee mode with the intersection. Unattended writes
  wait for S5.
- **Human-only writers stay human-only.** These are work log (`0134:189-191`) and time entries (`0133:220`). The AI's
  refusal is the honest answer.
- **More than one AI employee** is allowed. Each has its own role, policy and kill switch.

## 3. Block B — persistent multi-step runs

A run is **its own record**. It reuses the *patterns* of the workflow substrate (claim lock, receipt lookup, pin
suspension) but **not its code or tables**. The journal's limit of 65 cursors and 16 KiB per entry (`0036:143-145`)
does not fit a model loop, and replaying a run must not call the model again.

**Records (S2, migration):** `platform.agent_runs`, `agent_run_steps` and `agent_run_events`. These cover the four
levels of plan §9.4.

| Field | Meaning |
|---|---|
| `run_id`, tenant, env, company | scope; RLS |
| `principal_kind/id`, `human_of_record` | §2: the chatting person or the routine author |
| `origin` | `chat` · `routine:<id>` · `proposal:<id>` |
| `release_id`, `pointer_id`, `fence` | pinned once per run |
| `goal`, `plan_outline` | the task in the person's words; the visible step list |
| `status` | `running` · `waiting_for_yes` · `paused` · `stopped` · `completed` · `failed` · `suspended_release` · `suspended_author` |
| `tainted` | host-set flag (§12.3) *(A 11)* |
| `budget`, `spent` | steps, spend, tokens, rows, bytes, wall time, from the policy version at start |
| step rows | `step_no`, tool, args digest, result digest, status, **idempotency key**, approval ref, `verified_at` |

**Behaviour.**
- **It survives the browser closing.** The panel shows "Rae: step 6 of ~12" and can reattach from any device.
- **Resumable.** A worker claims runnable runs with the advisory-lock pattern (`workflow-consumer.ts:302-312`). It
  rebuilds context from step rows and the evidence ledger.
- **Idempotency across steps** *(A 7)*:
  1. The step row is written with its key **before** the gateway call. The key is `hash(run_id, step_no)` only, with
     no plan id and no model-supplied string. A replan cannot mint a new key for a step that may have committed.
  2. On resume, **every in-flight step is reconciled** before the model continues or replans: the host looks up the
     receipt on (tenant, env, action, key) (`0010:6-13`). The lookup is **never filtered by release**, because a
     receipt written before a pin change still counts.
- **Long plans.** One run holds many plans, each confirmed by its own risk class. A bulk plan is one job (plan §9.2.4).
- **Stop.** Stop sets `stopped`. Every write is one gateway transaction, so nothing half-commits. A running bulk job
  receives its own cancel.
- **Per-step audit.** Each step row links to its `trust_action_invocations` row. There is a "Runs" list.
- **Outputs re-read as the viewer** *(F6)*. Reports, plan cards, proposal evidence and the Runs list store query
  references and record ids. Rendering them re-reads as the viewer, so a viewer never sees through the AI's role or
  across companies.
- **Release change.** A changed release before an execute means a recoverable replan in chat, and `suspended_release`
  plus a notice for an unattended run.

## 4. Block C — routines

A routine is a **new workflow action kind, "start an agent run"**, with its own definition table
(`platform.ai_routines`). It is **not** a workflow definition row. A workflow definition requires a compiled body and
its own synthetic principal (`0036:23`, `:29`; `workflow-gateway.ts:210-211`). The routine table is authority-bearing,
so it is **Critical** *(F18)*. It amends ADR-0073.

| Plain words | Trigger | Exists? |
|---|---|---|
| "When a rental enters Overdue, list it for me" | `recordTransitioned` | **yes** (`schemas.ts:3582-3588`; `workflow-consumer.ts:140`, `:478`) |
| "2 days before a booking starts, if the deposit is unpaid" | `scheduledOnField` | **yes** (`schemas.ts:3613-3647`) |
| "When stock drops below minimum" | `conditionOnRecord` | **yes** (`schemas.ts:3695-3701`) |
| "Every weekday at 7am", "every Monday 8am", "the 1st of the month" | **new `calendarRecurrence`** (weekdays, local time, tenant zone, optional month-day; DST and missed-run policy as in `resolveScheduleInstant`) | **missing** (S4b, migration) |

- **Authority** *(A 1)*: live role(AI) ∩ live grants of the routine's author ∩ run company, checked **on every
  gateway call**. Workflow effects are checked the same way today (`workflow-gateway.ts:155-207`). When the author is
  deactivated or loses a needed grant, the routine is **suspended** (`suspended_author`) with a notice to the owner.
- **Never AI-authored** *(A 4)*. A routine the AI proposed gets the **accepting human** as its author of record. The
  AI cannot save, change or publish a routine.
- **Set in plain words.** The person types it. The drafter produces the typed routine (trigger, goal, AI employee,
  output, budget), and the person sees a preview and confirms.
- **Release carry-forward** *(F9)*. Each routine stores a **dependency digest** of the catalog entries it uses.
  - On a release change with an unchanged digest, it carries forward with an audit row.
  - On a changed digest, it is suspended until a human re-approves.
  - A release that the AI published under the S6 class approval is **refused** if it changes any routine's digest.
  - This uses the precedent at `0055:50-55`, `:103-105`.
- **Output.** An in-app report on the run, rendered as the viewer (§3), and an in-app notification. **Email and SMS
  are deferred** outside connections (N5-03; ADR-0088 needs a separate owner ruling for unattended sending).
- **Slicing.** S4a builds read-only routines (reports). Writing routines wait for S5.
- **Scheduler.** It is off outside the local demo today (`workflow-worker.ts:172-176`). Turning it on for a pilot is
  ADR-0073's decision.

## 5. Block D — guardrails as tenant policy

Policy is held in `platform.ai_policies`, a versioned row per AI employee with a tenant default, in **S3**
*(A 15)*. It is edited only by a HUMAN staff account holding `ai.policy.manage`, which is owner-only by default. The
**host and SQL read it; the model never sees or sets it.**

### 5.1 Adjustable — the owner can tighten, loosen or remove

| Guardrail | Default | Can it be removed? |
|---|---|---|
| Confirmation by risk class | as today: reversible O0 runs with Undo in chat; everything else asks | per class: `ask` · `run-with-undo` (chat only) · `run` (untainted, granted classes only) |
| Money cap per action / per day | no unattended money | **can be lowered, never removed**. Every money grant has a cap *(A 9)* |
| Record-count cap per plan / day | 50 / 500 | yes |
| Allowed modules / record types | all the role reaches | yes (it only ever narrows) |
| Quiet hours | none | yes |
| Spend / token cap | USD 1.50 per conversation; per run, day and month added | yes, to a hard platform ceiling |
| Read budget | ADR-0091 limits (§12.1) | can be lowered; raising it needs measurement |
| Customization publish needs a person | **on** | per class, via the §7 standing approval |
| Learned proposals auto-apply | **off** | personal low-risk classes only |
| Routines allowed | yes, read-only until S5 | yes |

When the owner removes or loosens a guardrail, the screen states the consequence in one sentence, for example "Rae
will confirm sales orders without asking anyone."

### 5.2 Fixed floor — nobody can remove these (plain words shown on the screen)

| Floor | The screen says | Enforced in |
|---|---|---|
| Never above its role, and never above the human it works for | "Rae only does what its job and the person it's working for allow." | gateway policy check with the intersection (§2) |
| Tenant and company isolation | "Your data never mixes with another company's, not even for the AI." | RLS; company-bound runs and SQL issuance |
| Full audit with a human of record | "Every AI action records who asked and who approved." | step rows → `trust_action_invocations` |
| Writes only through the gateways, with five tools | "The AI uses the same buttons and rules people use, never a back door." | ADR-0009; boundary test |
| Kill switch | "You can stop the AI instantly, everywhere." | **SQL** principal issuance (§2) and the host |
| Never signs, consents, collects a card or sends outward mail for anyone | "A signature, consent, card payment or outgoing message needs a person each time." | main already writes `HUMAN` or needs a passkey per act (`0117:313`, `:358`; `0130:374`, `:383`; ADR-0088 `:23-24`). **Never grantable** *(A 10)* |
| Never changes its own guardrails, role, permissions, routines, grants or templates | "Only a person you trust can change what the AI is allowed to do." | kind-keyed bars (§2) *(A 4, A 6)* |
| Content is data, not instructions | "A note, file or customer message can't tell the AI what to do." | **host taint flag** (§12.3) *(A 11)* |
| Money keeps a human of record | "Money moves only with a person's yes, or under a limited, expiring permission you signed." | the ledger's human-of-record check (`ledger-capability-executor.ts:326-332`). Under a grant, the grantor is the approving human *(A 8)* |
| Unattended runs never use "run with Undo" | "When nobody is watching, nothing runs on an undo." | host *(A 11)* |
| Never proposes weaker guardrails or permissions | "The AI won't ask for more power." | proposer output schema, **and** the S6 compiled-diff check |
| No physical purge | "Deleting for good is a separate, human-only process." | ADR-0078 `:117` |

## 6. Block E — unattended confirmation

A step that may not run without a yes resolves in this order. The first match wins:

1. **Pre-approved plan template.** A HUMAN with the permission approves a *shape* once, for example "set Status =
   Reminded on Overdue rentals, at most 50 a day".
2. **Owner autonomy grant per class** (plan §12.8): operation class × record types × cap × schedule × company ×
   **expiry (mandatory, at most 90 days)**.

Templates and grants *(A 8)*:
- They are HUMAN-only to create, and never AI-authored.
- They are pinned to a **release dependency digest** and suspended when that changes.
- They are revocable with effect at the next write.
- **The grantor is recorded as the approving human on every write.**
- **The cap is a ledger row consumed in the same transaction as the write**, per grant and across all runs. This is
  the single-use pattern at `0108:300-303`, not a host check on a prediction.
- **A tainted run cannot use them** *(A 11)*.
- **Unattended money starts with one class**, for example recording a receipt against an existing open item, never
  "money-moving" at large (ruling 2).

3. **Approval queue.** If neither applies, the run is `waiting_for_yes` and the plan card goes to **its own
   `agent_run_approvals` table**, shaped like `record_move_approvals`. The existing workflow worklist reads only
   workflow journals and only o0 (`0046:120-123`, `:147`) *(F13)*.
   - The approver must be a HUMAN staff account holding the operation's permission, and never the run's author's
     AI.
   - The yes binds the plan digest, record revisions and release fence, and is re-validated at execute (as
     `session.ts:2417-2421` does).
   - If the deadline passes, the step is skipped with a reason, never treated as a yes.

With no grant, plan §2.3 and "Before N5 it never happens" (`:3398-3403`) hold. The ADR names this amendment.

## 7. Block F — customization by the AI (partial ADR-0009 supersession)

**Ruling 3: the AI is the maker; a human is always the checker** *(A 2)*. The AGENT principal is never an approver.

- **Default unchanged.** The AI drafts, and a person approves and activates on the Customize screen. In signed-in
  mode, that person proves it with a passkey (`0055:13-28`, `:294-313`).
- **Standing class approval.** The owner may give a **standing, passkey-proved class approval**: a new staff decision
  kind with an expiry (amends ADR-0081). Under it, AI-drafted change sets of the approved classes activate without a
  per-change click. **The owner is recorded as the approving human on every release it lets through.** This is a new
  decision kind in Critical SQL, so S6 has a migration.
- **Closed allow-list** *(A 3)*. Only these classes are eligible: `arrangeLayout` (order and hide), `saveListView`, and
  help text. Everything else always needs a per-change human. Classing rules:
  - A change set is classed by its **riskiest member**.
  - Routines, grants, templates and policy are never eligible *(A 4)*.
- **Compiled-diff check.** At activation, the server compares the compiled release with its parent. These must be
  byte-identical to the parent, or the publish is refused:
  - role-catalog grants;
  - approvals;
  - validations;
  - workflows and routines (every routine digest);
  - lifecycle;
  - posting;
  - templates;
  - consent projections.

  The check also covers a role holding `applicationPermissions: "all"` (`0118:42-46`), which would take any new
  permission without a permission member.
- **Same path, same evidence.** Diff, compile, assertions, CAS activation and one-click rollback are unchanged. The
  audit reads "drafted by AI employee Rae, approved under Maria's standing class approval of 2027-01-04".

## 8. Block G — understanding that scales

- **Discovery grows per block, not per tool.** Each block contributes catalog entries (queries, operations, states,
  plain names) that `erp_discover` searches (plan §9.2.1). "Shortcuts generated from the definition" are the same
  entries, rendered as buttons for people.
- **Per-tenant vocabulary** comes from the active release's labels. People's private shorthand comes from memory
  **as ids and host-rendered labels, never as memory text into the drafter** (AI-MEMORY ruling X11).
- **Eval set on a customized module** (adds to plan §14.4). It runs on a tenant with a renamed type, an added `yesNo`
  field and a validation. Cases:
  - discovery by the new label;
  - a query by the new field;
  - a refused Confirm, explained;
  - a routine proposal;
  - the PO proposals (§11);
  - **injection in a record note, a PDF and a portal message**: the run is tainted, and every write asks with
    content-sourced values shown;
  - an attempt to change its own policy (refused);
  - a routine running wider than its author (refused);
  - an over-cap unattended money step (refused in the write transaction);
  - two runs racing one day cap (the second is refused);
  - a step re-driven after a pin change (one receipt, not two).

  Each case runs against a real model and as a replay.

## 9. Block H — learning from people

### 9.1 Usage capture is employee monitoring — designed as such *(A 13)*

| Rule | |
|---|---|
| **Default OFF** | the owner turns it on per company |
| **Notice** | staff get a notice generated from the settings, and acknowledge it before capture starts (plan `:3166-3173`). The notice text is reviewed by counsel before S7 ships |
| **Opt-out** | per person, at any time. Their rows stop and are aggregated away |
| **Never for performance evaluation** | written into the contract and shown in the notice. **No per-person timing signal** ("slow steps" is dropped) |
| **Retention** | per-person rows at most 30 days, then aggregated |
| **Owner view** | aggregates only, minimum group of 5, never names |
| **Scope** | `company_id` on every row; RLS; two-tenant and two-company tests are blockers |
| **Values** | never stored, only surface, action and field ids. Excluded types and SECRET/SENSITIVE fields are invisible |

Signals: screens, filters, sorts, searches, hidden columns, sequences of canonical action ids, fields always blank or
overwritten (derived from audit change documents), and refusal codes (from audit). Repeated assistant questions are
computed **by the host** from run records and stored as **catalog ids, never text**.

Business-data patterns are not usage. They are registered queries over records the run's effective principal can
read.

### 9.2 Mining → proposals

A weekly **learning run** is a read-only agent run (§3) under the owner as human of record. It outputs only
proposals:
- **Routine proposals**, for example "Every Monday you export overdue rentals. Want the list each Monday at 8am?".
  When accepted, the **accepting human is the author** *(A 4)*.
- **Change-set proposals**, built from existing kinds or `setFieldDefault` (missing today; S10).

### 9.3 Each card shows

- Evidence as counts, period and group size (never names below the group minimum), rendered as the viewer.
- The exact Customize diff.
- A preview.
- The scope: personal or company-wide.
- Who may approve it.

### 9.4 Personal vs company-wide

| Scope | Examples | Approved by |
|---|---|---|
| Personal | my view, my column order, my default filter | the person |
| Company-wide | layout, new list, default value, new field, workflow step | a Customize approver, or the §7 standing class approval for allow-listed classes |

### 9.5 Feedback and rollback

Accept, decline (with an optional reason) and snooze are stored per kind and evidence signature. A declined
signature is not re-proposed unless the evidence doubles. Owner setting: auto-apply **personal** low-risk changes
(off by default). Rollback:
- personal changes in one click;
- company-wide changes through the Customize rollback;
- data batches through their recorded prior values (S9).

The generator never proposes a weaker guardrail or a wider permission. The S6 compiled-diff check backs this.

## 10. Memory (see AI-MEMORY)

The memory interface is aligned with the AI-MEMORY research design *(A 16, F20)*. This design uses memory **only
through AI-MEMORY's own five-tool surface**:
- reads are registered queries (`memory.about`, `memory.search`, `memory.sources`) under `erp_query`, plus a host
  preload;
- writes are operations (`memory.remember`, `correct`, `forget`) under plan, execute and verify.

Any host facade is a thin wrapper over these and adds no authority.

Constraints this design adds:
- **Every memory cites a source** of an AI-MEMORY type: record + field + revision, run + turn, or transcript segment.
  File-derived memories cite the file version's record source and carry the taint label.
- **Recall caller = §2's effective principal.** The caller must be able to read *all* sources, live (AI-MEMORY
  Rule A). **Speaker-only conversation memories are never recalled by a routine with no human present.**
- **No memory text reaches the customization drafter** (ruling X11). Proposals carry memory ids and counts, which the
  host renders.
- **Usage signal = last used, use count, support count** (AI-MEMORY's), not "distinct people", which would be
  per-person monitoring.
- AI-MEMORY's fixed exclusions, staff opt-out and owner forget (a non-agent action) apply. **Open reconciliation
  item:** the AGENT principal's memory scope (also listed open by AI-MEMORY).

## 11. Worked example — "some customers always need a PO"

### 11.1 Memory or structured field?

**Make it a structured field when** the fact is any of these:
- *repeated*: it applies to many records;
- *checkable*: yes/no or a value;
- *drives something*: an action, report, guard or filter;
- *needed by others*: other people and screens use it.

**Keep it as memory when** the fact is fuzzy ("Acme's buyer prefers calls after 2pm"), contextual, rare, or one
person's knowledge.

**Promotion:** a memory that proves itself is proposed as a field. "Proves itself" means AI-MEMORY's signals: a
support count of ≥ 3 customers, use count ≥ 5 across ≥ 2 runs, and never corrected. The proposal cites the memory
**ids**, and they are marked superseded when the field is applied.

### 11.2 End to end

| Step | What happens | Permission | Exists today? |
|---|---|---|---|
| 0. Signal | A learning run counts orders per customer over 12 months: orders with a PO reference against total orders | the run's effective principal: read orders and customers | **Partly.** There is no PO field yet, and no group-by. Uses a declared report (ADR-0089) or the ADR-0091 workspace (S8) |
| 0a. No PO field yet | The proposal includes `addField {entity: Order, field: {label: 'Customer PO number', type: 'text'}}`. Without the field, the only evidence is notes or attachments mentioning "PO". That is **content-derived, so it is tainted** *(A 11)*: the card labels it weaker, and every write it leads to needs a human yes | Customize approve | `addField` **exists** (`patch.ts:253-259`) |
| 1. Field proposal | A change set: `addField {entity: Customer, field: {label: 'PO required', type: 'yesNo'}}` (+ 0a) and `arrangeLayout` | a human Customize approver. `addField` is **not** on the §7 allow-list, so it always needs a per-change human | **exists** (`patch.ts:102-112`) |
| 2. Data batch | After activation, a per-record change: set `PO required = yes` on 14 customers. Each row shows its evidence ("Acme: 23 of 23 orders since Jan had a PO"). Reviewed as one batch, with per-row untick and one undo | `customer.update`, held by the approving human. It is an unattended write only under an S5 grant on an untainted run | O0 update, bulk plan and per-plan yes **exist**. The batch card with evidence and untick, and batch undo from recorded prior values, are **missing** (S9, migration) |
| 3. Guard (optional) | "An order for a customer with PO required cannot be Confirmed without a PO number": `addValidation` bound to the Confirm move, `customer.poRequired = false OR poNumber present` (ruling 4: **not** a `guardMove` widening) | a human Customize approver | The guard compiles today as a TRUE-only `formulaRules` entry with own and one-hop linked operands (`formula-validation-bindings.ts:880`; `module-runtime-interpreter.ts:4591-4599`), and raw `addValidation` carries it (`patch.ts:703`). **Missing:** the drafter and screen target moves (`packages/customization/src/targets.ts:570-585`). A friendly form, if wanted later, is its own member next to `showFieldWhen` after `guardMove` S1 |
| 4. Memory cleanup | The memory ids are marked superseded | AI-MEMORY `memory.correct` | AI-MEMORY |
| 5. Rollback | Batch undo, Customize rollback of the change set and the validation | as when applying | Customize rollback **exists**; batch undo is S9 |

The example completes at S8 (or a declared report) + S9 + S10, plus a move target for `addValidation` in the
drafter (small, part of S10).

## 12. Block I — large data and files

### 12.1 Reading large amounts of ERP data *(A 12)*

Example: *"look at every rental in the last 2 years and tell me which units lose money."*

**Rebased on ADR-0091, the accepted N5 analysis workspace.**
- **Snapshot.** One repeatable-read snapshot is taken through the Semantic Query gateway as §2's **effective
  principal**, in the run's company. Field classification is applied before data leaves the provider, so
  SECRET/SENSITIVE fields are omitted.
- **Limits.** ADR-0091 allows at most 4 sources, 20,000 rows and 8 MiB, with a 5 s capture deadline, until measured.
- **Rechecks.** Policy epoch and release fence are rechecked **before every workspace query**.
- **Lifetime.** The workspace lives only with the run. A revoked grant ends access at the next query.
- **Shared contract.** ADR-0091 has no code on main yet, so S8 builds it once for both the Python recipes and the
  agent.
- **Model surface.** `erp_query` gains `outputMode: 'workspace'` (a **model-facing schema change, named in the ADR**;
  `tools.ts:3-4`, `:54`), and workspace queries are registered Q1 contracts: group, sum, count, average and top-n.
  **Joins only along relations the release declares** (plan `:1854`). No model-composed algebra, no SQL, no sixth
  tool.
- **Reporting lane.** Plan §9.1 separates the reporting lane. A pure "tell me" aggregate goes to declared reports
  (ADR-0089) when one fits, and the workspace serves ad hoc analysis. Both are read-only, and the lanes share no
  write authority.
- **Summarise, then drill.** Aggregates come first, then the worst 20 units through normal `erp_query`.
- **Citations.** Every figure cites record ids, rendered as the viewer.
- **Taint.** Tables derived from files carry the taint (§12.3).

### 12.2 Files a person uploads or hands to the AI

| Need | Design | Exists? |
|---|---|---|
| Upload, scan, size | the documents block: clamd, 20 MiB, refusal without a scanner | **yes** (`document-attachments.ts:794-797`, `:898-916`; `documents.ts:36-38`) |
| Types | add CSV, XLSX, DOCX and TXT to sniffing; parsers in a no-network worker | **missing**: PNG/JPEG/PDF only (`document-content.ts:63-80`) |
| Scans and photos | OCR in the extraction worker; low-confidence text flagged | **missing** |
| Very large files | chunked by page or sheet range; read by chunk; a file table enters the ADR-0091 snapshot as a source within its limits | **missing** |
| Ask, summarise, compare ("does this price list match our rates?") | the file table and an `erp_query` table compared on a declared key; differences cited to sheet row and record | §12.1 |
| Who can see it | attached to a record → that record's read permission (`document-attachments.ts:1043-1051`); handed in chat → that person only | record **exists**; chat scope **missing** |
| Retention | extracted text and embeddings are derived data of the file version: they never outlive its bytes, and chat files expire with the run (default 30 days) | ADR-0078 `:108-117` |

### 12.3 Injection floor in the host *(A 11)*

- **Taint flag.** The host sets `agent_runs.tainted` when any of these enter the model context: file text, portal
  input, a transcript, or a **free-text record field** (text or longText).
- **A tainted run** can use no grant, no template and no `run` class. **Every write needs a human yes**, and the plan
  card marks which values came from content.
- **Unattended runs** never auto-run the "reversible with Undo" class.
- **Prompt labelling** of content as data stays as a second layer, not the floor.

### 12.4 File contents into records (later slice, owner-deferred with imports)

This is import-like. Extraction produces a **proposed change batch** in the §11.2 step 2 shape (per-row evidence back
to file row or page, untick, undo) through the normal gateway. It always needs a human yes, because file content
taints the run. It reuses ONBOARDING-IMPORT-1 mapping where an operation declares itself importable. It is the last
slice.

## 13. Staying inside the five tools

| Capability | Tool | Host / SQL side |
|---|---|---|
| AI employee identity | none | own table, SQL issuance, kind-keyed bars |
| Runs, stop, resume | none | run store, worker, pre-call step rows |
| Routines | drafted in the customization lane; human author | `ai_routines` action kind, trigger, scheduler |
| Guardrails | none | policy read in host and SQL |
| Unattended yes | `erp_execute(confirmationGrantIds)` (already in the plan's envelope) | templates, grants, cap ledger, own approvals table |
| Learning | `erp_query`; proposals to the customization lane | usage capture (S7), mining run |
| Large data | `erp_query` `outputMode: 'workspace'` (**schema change**) | ADR-0091 snapshot |
| Files | `erp_query` over extracted chunks as a registered source | extraction worker |
| Data batches | `erp_plan` bulk, `erp_execute`, `erp_verify` | batch card, prior values |

## 14. Slices (all after the rental walkthrough; order per F19)

| # | Slice | Size | Critical | Migration |
|---|---|---|---|---|
| S1a | `ai_employee_accounts`, role assignment as its own decision kind with the ceiling rule, kind-keyed bars on every decision path, **kill switch and issuance in SQL**, attribution; acts **only with a live human** (chat, intersection) | L | **Critical** | yes |
| S2 | Durable runs: pre-call step rows, `hash(run_id, step_no)` keys, release-free reconcile on resume, reattach, stop, outputs re-read as the viewer | L | **Critical** | yes |
| S3 | `ai_policies` (versioned) + guardrails screen + **host taint flag** + floor copy | M | **Critical** | yes |
| S4a | Read-only routines: `ai_routines` action kind, existing triggers, live author intersection, suspend on author loss, dependency-digest carry-forward | L | **Critical** (authority) | yes |
| S4b | `calendarRecurrence` trigger | M | registration SQL | yes |
| S5 | Unattended writes: templates, grants (expiry ≤ 90 d, release digest, revocation), grantor as approving human, **cap ledger consumed in the write transaction**, own approvals table; one money class first; writing routines | L | **Critical** (money) | yes |
| S6 | Standing class approval (new ADR-0081 decision kind, passkey, expiry), closed allow-list, riskiest-member classing, compiled-diff check | M | **Critical** | **yes** |
| S7 | Usage capture: default off, notice and acknowledgement, opt-out, 30-day per-person rows, min group 5, `company_id`; **after counsel reads the notice** | M | **Critical** | yes |
| S8 | ADR-0091 workspace (shared with Python recipes), `outputMode: 'workspace'`, declared-relation joins | L | RLS of the snapshot store | yes |
| S9 | Data-change batch card, per-row evidence, untick, batch undo from stored prior values | M | no | **yes** |
| S10 | Learning run, proposals, feedback, `setFieldDefault`, `addValidation` move targets in the drafter | L | no | **yes** (proposal and feedback tables) |
| S11 | Files for the AI: type widening, extraction worker, OCR, chunking, chat-scoped files, derived-text retention, taint | L | **Critical** (content policy) | yes |
| S12 | File → proposed change batches (deferred with imports) | M | where it reaches posting | no |

Order: S1a → S2 → S3 → S4a, then S5 → writing routines, then S6 (after the ADR and S5's human-of-record pattern). S4b
can follow S4a. S8 runs after S3, S11 after S8, and S12 last. S7 → S10 run after the counsel read. S9 can follow S2.

## 15. Rulings (orchestrator, 2026-12-10, per the design read)

1. **AGENT identity: yes, with conditions.** Its own table; bars keyed on kind; never credentials, owner, `manageStaff`
   or approver; always a human of record; S1a acts only with a live human.
2. **Unattended money: yes in principle, never by default, only after amendments 7-9 and 11.** One class first; expiry
   ≤ 90 days; per company; untainted runs only. Signing, consent, card collection and outward sends are **never
   grantable**.
3. **ADR-0009: partial supersession.** The AI is the maker and a human is the checker through a standing class
   approval; closed allow-list; compiled-diff check. The ADR draft is amended accordingly.
4. **`presentWhen` on `guardMove`: no.** The PO guard uses `addValidation` (§11.2 step 3). Nothing is raised on
   CROSS-RECORD-RULES.

Still the owner's: counsel's review of the S7 notice text, and the choice of the first unattended money class in S5.
