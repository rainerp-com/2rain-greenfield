# AI-EMPLOYEE — the assistant as an AI employee: runs, routines, settings, learning, large data and files

> **Historical; see [AI-EMPLOYEE-S1](../execution/packets/AI-EMPLOYEE-S1.md), the only slice built.** The owner has not decided whether this continues; nothing here is a promise.**
>
> Carried by NOTES-CARRY-1 from `packet/AI-EMPLOYEE-DESIGN` `318698152`. The text below is as written then: its status,
> line numbers and plans are not current. Records and reviews it names may exist only on that branch.

Status: AMENDED (second amendment, 2026-12-10). Docs only, no code. Packet `AI-EMPLOYEE-DESIGN`, base `origin/main` `506750fd`.
History: first design → design read ([AI-EMPLOYEE-design-read](../execution/reviews/AI-EMPLOYEE-design-read.md), BUILD WITH
AMENDMENTS 1-16) → first amendment (restrictive: a fixed floor of twelve prohibitions) → **this amendment, which applies the
owner direction below and overrides the review wherever they conflict.** Review amendments that are about *correctness* are all
kept (marked *(A n)*). Review amendments that were about *restriction* became **settings** (§0, §5).
**Side track:** nothing here precedes or delays the rental walkthrough. Every slice in §14 starts after it.
**Demo-only until sign-in closes:** the assistant is wired only in LOCAL_DEMO (`apps/api/src/composition-root.ts:231-233`), and the
workflow scheduler is off unless `NORTH_STAR_WORKFLOW_SCHEDULER` is set (`packages/postgres-provider/src/workflow-worker.ts:172-176`;
ADR-0073 `:42-43`). **Every Critical tier below stays demo-only until sign-in closes**, whatever the settings say.
Proposed ADR: [ADR-0095-ai-employee-principal-and-governed-autonomy](../decisions/ADR-0095-ai-employee-principal-and-governed-autonomy.md) (status Proposed).
Memory storage is out of scope. §10 aligns with the AI-MEMORY design (`origin/packet/AI-MEMORY-DESIGN`, `docs/design-notes/AI-MEMORY.md`).

**Owner, 2026-12-10, verbatim:**
- *"make sure our ai can do everything in the app, like everything, as many steps as needed, run task, understand and act, be an employee, set routines, everything possible, (allow to set guardrails or remove them)"*
- *"the ai also needs to be able to learn from people and either create routines/propose routines, change the app to best suite people usage patterns/needs"*
- *"for example if the ai realizes hey there are some customers that always need a po, it could either create memories or create a field on customers and flip it for each customer"*
- *"i want it to be able to read large chunks of data when needed, including just files i upload and give to it"*
- **New direction, 2026-12-10 (overrides the review where they conflict):** *"dont place strict rules, make the ai as capable as possible then after i can figure it out later"*

## Governing principle: maximum capability; everything a setting

The AI employee can do everything the app can do, as many steps as needed, on its own schedule. **Nothing is a hard-coded
prohibition unless it protects the owner rather than limiting the AI** (§5.2, six short items). Every other limit is a **setting
the owner controls**: switch on, off, raise or remove, each with a plain-words warning of what it risks, and each with a documented
**Recommended preset** (what the design read advised). The owner can start wide open and tighten later, or the reverse.

**The design in one paragraph.** The AI employee is a principal with a role, held in its own account table; its role can be anything
the owner assigns, up to full owner-equivalent business permissions. It keeps the five tools and the two gateways, because that is
how its actions are checked, logged and undone, not because it is limited (the AI can still do everything the app can do). Runs are
durable and resumable. Routines run on a schedule or a trigger. Unattended work, including money, is a setting. The AI may draft and,
when the owner opts in per kind, publish Customize changes. Learning produces routines, fields and changes; auto-apply is a setting.
Large data goes through the ADR-0091 workspace; files are scanned documents the AI can read. Content that entered the run is tracked
by a host taint flag, and what a tainted run may do is a setting.

---

## 0. Review said / Owner direction / Design now

| # | Review said | Owner direction | Design now |
|---|---|---|---|
| 1 | Fixed floor of 12 items nobody can remove (§5.2 of the first amendment) | No strict rules | Floor cut to **six always-on protections** (§5.2). The other six became settings (§5.1) |
| 2 | Unattended money: never by default; one class first; expiry ≤ 90 d mandatory; a cap can be lowered but never removed (A 8, A 9, ruling 2) | Maximum capability | **Setting per money class.** Cap and expiry are **optional**; unattended money allowed for any class the owner switches on. Default: money-moving asks. The grantor is still recorded as approver of record, and **when a cap is set** it is consumed in the write transaction |
| 3 | Signing, consent, card collection, outward sends never grantable (A 10) | Maximum capability | Outward sends and signing **for the business**: settings (default: ask). Signing or consenting **as the customer: always off** (§5.2; legally the customer's own act) |
| 4 | Tainted runs cannot use grants or "run" classes; every write needs a human yes (A 11) | Setting | **Tainted-run handling** setting: default "tainted runs ask before acting"; owner may switch to "trust". The host still computes the flag (correctness: only the host knows provenance) |
| 5 | Unattended runs never use "run with Undo" | Setting | Part of the confirmation setting. Recommended preset: asks; default: the class setting applies |
| 6 | AGENT is never an approver; maker = AI, checker = human; closed allow-list `arrangeLayout`, `saveListView`, help; compiled-diff must be byte-identical for roles, approvals, validations, workflows, lifecycle, posting, templates, consents (A 2, A 3, ruling 3) | ADR-0009 superseded | **Per kind, a one-time explicit, passkey-proved owner opt-in** lets the AI publish that kind, including permissions/roles. Default: a person approves. The compiled diff is still computed, but to **classify** the change against the opted-in kinds (correctness: the model must not self-declare its class), not to forbid |
| 7 | Routines never AI-authored; author = accepting human (A 4) | Setting | Default unchanged (AI proposes, a person accepts and is author of record). **"AI may create routines" setting**; the owner who switches it on is author of record |
| 8 | Routine authority = live role(AI) ∩ live author grants (A 1) | Setting | **Default kept.** The owner may grant a routine the AI employee's **full role**. Either way authority is checked live on every call |
| 9 | Usage capture default OFF, opt-out, min group 5, 30-day rows (A 13) | Default ON with the legally required notice shown automatically | **Setting, default ON.** The notice is generated from the settings and shown to staff automatically. Opt-out, retention, minimum group and owner detail level are settings with the review's values as the Recommended preset |
| 10 | Policy edit is owner-only | (consistent) | Still: only a human owner changes AI settings (§5.2) |
| 11 | AI role can never be owner, `manageStaff` or approver (ruling 1) | AI role can be anything the owner assigns | **Any role up to full owner-equivalent business permissions.** The AI cannot assign roles to itself (§5.2) |
| 12 | Money caps checked at plan and at execute (F12) | (correctness) | **Kept as correctness:** a cap, when set, is a ledger row consumed in the write transaction |
| 13 | Read budget = ADR-0091 limits until measured | Maximum capability | ADR-0091 limits are the **default**; the owner may raise them (setting, with the cost warning) |

Rulings that stay as written: **(1) AGENT has its own table: yes.** **(4) `presentWhen` on `guardMove`: no; the PO guard uses
`addValidation`.** Rulings (2) and (3) are restated in §15 as settings.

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
| **AI employee, chat** | AI employee "Rae" | **live role(Rae) ∩ live grants(Maria) ∩ run company** (setting: the owner may let chat use Rae's full role) | "AI employee Rae (asked by Maria)" | `execution = AGENT Rae`, `initiating_human = Maria`, `approving_human` = whoever said yes, or the owner whose setting allowed it |
| **AI employee, routine** | AI employee "Rae" | **default: live role(Rae) ∩ live grants(routine author) ∩ run company.** Setting: the routine may use Rae's full role *(A 1)* | "AI employee Rae (routine by Maria)" | `initiating_human = author`, `approving_human` = grantor, queue approver or the owner who switched the setting on, `delegation_id` = the setting or grant row *(F8)* |

- **Role: anything the owner assigns**, up to full owner-equivalent business permissions. The role-grant flow keeps its ceiling rule
  for *people* (a non-owner grants only what they hold, `0118:109-122`); an owner can assign any role. **Only a human owner assigns
  or changes the AI's role.** The AI may propose a role change; it cannot make one (§5.2).
- **Live authority check on every gateway call** *(A 1)*, in both modes: the role is read live, the human of record's grants are read
  live where the mode intersects, the company is bound. Widen or narrow the role and the next call obeys. This is correctness, not a limit.
- **Own table, not `staff_accounts`** *(A 5)*. `platform.ai_employee_accounts` (tenant, env, principal id, display name, status,
  killed, created_by). It avoids the `staff_accounts` passkey handle, invitation and recovery columns (`0045:23-25`, `:32-50`), so an AI
  row can never become a person with the AI's history. Memberships work as they stand (bare principal id, `0025:47-60`). **Cost:** role
  assignment resolves its subject from `staff_accounts` (`0118:131-132`), so assigning a role to an AI needs its own decision kind and
  target reader.
- **Decision bars keyed on principal kind** *(A 6)*: the bars become "the decider is a HUMAN staff account, or an AGENT acting under a
  recorded owner opt-in row (§7)". The bars to extend: staff decisions (`0055:121`), memberships (`0118:80`), the approval worklist
  (`0046:135-138`), release approval, record-move approval (`0119:76-77`), Customize propose and approve (`0055:363-377`, `:294-313`),
  autonomy settings, plan templates. An AI can never change *the settings that govern itself* (§5.2); a second AI employee never acts
  as another's approver unless the owner's opt-in names that kind.
- **Off switch and issuance in SQL** *(F7)*. An AGENT principal acts only when its account is active and not killed, a run row exists
  for the call, and the run's company matches (mirrors the session-less workflow principal tied to a registered row, `0038:178`).
- **First slice acts with a live human** *(A 15)*: S1 ships chat in AI-employee mode with the intersection; unattended work arrives in S3/S4.
  This is sequencing, not a limit.
- **Human-only writers.** Work log (`0134:189-191`) and time entries (`0133:220`) write `HUMAN` today and stay people's. Likewise card
  collection and contract signatures write `HUMAN` literally (`0117:313`, `:358`; `0130:374`, `:383`): the AI can prepare and send these to
  the customer for *their* act. Signing for the business is slice S11 and needs those writers widened.
- **More than one AI employee** is allowed. Each has its own role, settings and off switch.


---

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
| `tainted` | host-set provenance flag (§12.3); what it does is a setting |
| `budget`, `spent` | steps, spend, tokens, rows, bytes, wall time, from the settings version at start |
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


---

## 4. Block C — routines

A routine is a **new workflow action kind, "start an agent run"**, with its own definition table (`platform.ai_routines`). It is **not**
a workflow definition row: a workflow definition requires a compiled body and its own synthetic principal (`0036:23`, `:29`;
`workflow-gateway.ts:210-211`). The table is authority-bearing, so it is **Critical** *(F18)*. It amends ADR-0073.

| Plain words | Trigger | Exists? |
|---|---|---|
| "When a rental enters Overdue, list it for me" | `recordTransitioned` | **yes** (`schemas.ts:3582-3588`; `workflow-consumer.ts:140`, `:478`) |
| "2 days before a booking starts, if the deposit is unpaid" | `scheduledOnField` | **yes** (`schemas.ts:3613-3647`) |
| "When stock drops below minimum" | `conditionOnRecord` | **yes** (`schemas.ts:3695-3701`) |
| "Every weekday at 7am", "every Monday 8am", "the 1st of the month" | **new `calendarRecurrence`** (weekdays, local time, tenant zone, optional month-day; DST and missed-run policy as in `resolveScheduleInstant`) | **missing** (S3b, migration) |

- **Authority** *(A 1)*: **default** = live role(AI) ∩ live grants of the routine's author ∩ run company, checked on every gateway call
  (as workflow effects are, `workflow-gateway.ts:155-207`). **Setting "routine authority":** the owner may grant a routine the AI
  employee's **full role**. Then the call is checked against live role(AI) and the company, and the owner who switched it on is the
  approver of record. If the author is deactivated or loses a needed grant under the default mode, the routine is **suspended**
  (`suspended_author`) with a notice to the owner. That is correctness (a routine must not outlive its author's authority by accident).
- **Authorship.** The person types it in plain words; the drafter produces the typed routine (trigger, goal, AI employee, output,
  budget); the person previews and confirms. **Default:** the AI proposes and a person accepts, and the accepting person is the author
  of record. **Setting "AI may create and edit routines":** the AI saves routines itself, and the owner who switched the setting on is
  author of record. Warning shown: "Rae can schedule its own work."
- **Release carry-forward** *(F9, correctness)*. Each routine stores a **dependency digest** of the catalog entries it uses. An unchanged
  digest carries forward with an audit row, so frequent AI publishing does not suspend everything. A changed digest suspends the routine
  until the author (or owner, if the AI is allowed to edit routines) re-approves or the routine is re-saved. This uses the precedent at
  `0055:50-55`, `:103-105`.
- **Output.** An in-app report on the run, rendered as the viewer (§3), plus an in-app notification. Outward email and SMS follow the
  outward-send setting (§5.1) and wait for outside connections (N5-03; ADR-0088).
- **Scheduler.** Off outside the local demo today (`workflow-worker.ts:172-176`); turning it on for a pilot is ADR-0073's decision.

---

## 5. Block D — settings the owner controls

Settings live in `platform.ai_settings`, a **versioned row per AI employee with a company default**. They are edited **only by a human
owner** (permission `ai.settings.manage`). The **host and SQL read them; the model never sees or sets them**, though it may *propose*
a change, which appears as a card for the owner. The first build slice ships the table with the defaults below and enforces it; the
screen follows in S6. Each setting's screen line states the risk in plain words.

### 5.1 Settings (A): the owner can turn on, off, raise or remove each

| Setting | Default | If the owner loosens it, the screen warns | Recommended preset (the review's advice) |
|---|---|---|---|
| **Confirmation per risk class** (read · reversible edit · create/update · bulk · delete/retire · **money-moving** · **outward send** · sign for the business · Customize change · permissions/roles). Per class: `ask` · `run` · `run-with-undo` | AI **acts within its role without asking**, **except it asks before money-moving and before sending anything outside the company** | "Rae will [create sales orders / post receipts / email customers] without asking anyone." | ask for money, outward, bulk, delete, permissions |
| **Unattended money**, per money class | **off** (asks) | "Rae will move money while nobody is watching, up to the cap below, or without limit if you set none." | one class first (e.g. recording a receipt on an open item), cap and 90-day expiry set |
| **Money cap** per action / day / month, and **expiry** | **none required**; optional | "With no cap, one wrong run can move any amount." | cap set; expiry ≤ 90 days |
| **Record-count cap** per plan / day | none | "A mistaken batch can change many records before anyone sees it." | 50 / 500 |
| **Modules and record types** the AI may touch | all its role reaches | (narrowing only) | the modules the job needs |
| **Quiet hours** | none | "Rae may act at any hour." | outside business hours: reads only |
| **Spend cap** (model cost) per conversation / run / day / month | USD 1.50 per conversation as today; run, day, month unset | "A runaway run can cost without limit." | the as-today values plus a daily cap |
| **Read budget** (ADR-0091 workspace) | ADR-0091 limits: 4 sources, 20,000 rows, 8 MiB, 5 s | "Larger reads are slower, cost more and hold more data at once." | the ADR limits until measured |
| **AI publishes Customize changes**, **per kind** (every patch kind, including permissions/roles, workflows, validations, lifecycle, posting, templates) | **a person approves every kind** | "Rae will change how your app works [and who can do what] and the change goes live without a person looking." Needs a one-time explicit, passkey-proved owner opt-in for that kind (§7) | `arrangeLayout`, `saveListView`, help text only |
| **Maker-checker** on AI-drafted changes | **on**: the approver is never the maker | "Rae may approve what Rae drafted." | on |
| **Learned proposals auto-apply** | **off** | "Changes Rae learns from usage will apply on their own." | personal low-risk classes only |
| **AI may create and edit routines** | **off** (proposes) | "Rae can schedule its own work." | off |
| **Routine authority** | author's grants ∩ AI role | "A routine will run with Rae's full role, not just its author's rights." | author's grants |
| **Usage capture** | **ON**, with the staff notice shown automatically (§9.1) | "Rae watches how staff use the app to find patterns." | on with the notice, opt-out, 30-day rows, groups of 5+, never for performance review |
| **Tainted-run handling** | **"tainted runs ask before acting"** | "Rae will act on text from a note, file, portal or message even if that text is trying to steer it." (`trust`) | ask |
| **Signing or consenting for the business** | **off** (asks) | "Rae can sign contracts or accept terms for your company." (needs S11) | off |
| **Outward send** (email, SMS) unattended | **off** (asks) | "Rae can message customers and suppliers on its own." | off until connections exist |
| **AI's role** | the owner assigns it | "The AI can do whatever this role can." | the job's role, not owner |
| **Approval queue approvers** | any human holding the operation's permission | — | same |

Every setting is versioned; each change is an audited decision by the owner. A setting that is "off" or "ask" is not a ban; the owner
can switch it on at any time.

### 5.2 Always on (B): protections for the owner, not limits on capability

1. **Your data stays yours.** Tenant and company data isolation: another business's data is never visible, not even to the AI. *(RLS; company-bound runs and SQL issuance.)*
2. **The AI cannot change its own settings, role or permissions.** Only a human owner can; the AI may propose them. *(Kind-keyed bars (§2); the compiled-diff check refuses a published change that alters a role the publishing AI holds or any AI setting.)*
3. **Every AI action is logged**, with who or what authorised it. *(Step rows → `trust_action_invocations`; the human or setting of record on each write.)*
4. **There is an off switch.** You can stop the AI instantly, everywhere. *(SQL principal issuance and the host.)*
5. **Writes go through the app's normal gateways** (the five tools). This is how actions are checked, logged and undone; it is not a capability limit, because the AI can still do everything the app can do. *(ADR-0009; boundary test.)*
6. **The AI never signs or consents *as the customer*.** That is legally the customer's own act. It may sign or consent *for the business* if the owner grants that (§5.1). *(Main already writes `HUMAN` for customer signature and consent evidence.)*

Nothing else is fixed. In particular these former floor items are now settings: money keeps a human of record (the grantor or setting
owner is recorded, §6), unattended "run with Undo", tainted-run handling, no outward sends, no proposals that widen permissions, no
publishing of roles/approvals/validations. (Plan §7.4's retention rule, that physical purge is an administrative process and not an
agent tool, is the app's own rule and applies to the AI exactly as to people; this design neither adds nor removes it.)

---

## 6. Block E — unattended confirmation

For each step the confirmation setting for its risk class decides:

1. **`run` (or `run-with-undo`)**: it executes. The approver of record is **the owner who switched the setting on** (or, under a
   grant or template, the grantor). That is correctness, not a limit: money writes on main require an approving human or a HUMAN principal
   (`ledger-capability-executor.ts:326-332`; SQL re-verifies at commit, `0074:283-300`, `0108:317`), so the setting row carries that human
   into the write's `approving_human` and `delegation_id` *(A 8, F8, F10)*.
2. **`ask`**: the plan goes to the person chatting, or, when nobody is present, to **its own `agent_run_approvals` table** shaped like
   `record_move_approvals` (not the workflow worklist, which reads only workflow journals and o0, `0046:120-123`, `:147`, *F13*). The
   approver is a human holding the operation's permission. The yes binds plan digest, record revisions and release fence and is
   re-validated at execute (as `session.ts:2417-2421` does). If a deadline passes, the step is skipped with a reason, never treated as a yes.
3. **Optional narrowing instruments**, for an owner who wants limits without turning a class fully off: **plan templates** ("set Status =
   Reminded on Overdue rentals, at most 50 a day") and **autonomy grants** (class × record types × cap × schedule × company × optional
   expiry). Both are human-created, revocable with effect at the next write, and pinned to a release dependency digest.

**Correctness rules that hold in every configuration:**
- **Cap consumption** *(A 8, F12)*: **when a cap is set** (money, record count, spend per grant), it is a ledger row **consumed in the
  same transaction as the write**, per setting or grant and across all runs, so two routines or a resumed run cannot together exceed it.
  A host check on a prediction is not enough. No cap set: no ledger row.
- **Grantor recorded**: the human who set the class to `run`, or issued the grant, is `approving_human` on every write it lets through.
- **Revocation takes effect at the next write**, and a release dependency-digest change suspends a template or grant pinned to the old one.
- **Money is plan §2.3's default and the owner's to change**: with no setting switched on, nothing money-moving runs unattended. This
  design names the amendment to plan `:282`, `:3398-3403` ("Before N5 it never happens") in the ADR.


---

## 7. Block F — customization by the AI (ADR-0009 superseded where the owner opts in)

**Default: the AI drafts, a person approves and activates** on the Customize screen, with the passkey proof in signed-in mode
(`0055:13-28`, `:294-313`). The owner can change this **per patch kind**, for any kind, including permissions and roles, workflows,
validations, lifecycle, posting and templates.

- **Per-kind opt-in.** A one-time, explicit, **passkey-proved owner decision** (a new staff decision kind, amending ADR-0081) records:
  kind, optional expiry, optional scope (record types), and the owner. Until it exists for a kind, that kind needs a person. The screen
  shows the §5.1 warning in plain words, e.g. "Rae will change who can do what, and it goes live without anyone looking."
- **Grantor is approver of record.** Each release the AI lets through records the opting-in owner as the approving human and the AI as
  the maker, e.g. "drafted by AI employee Rae, approved under Maria's opt-in for *layout* of 2027-01-04". The AI never signs a passkey
  proof; the opt-in row carries the owner's proof *(A 2: the checker is a recorded human decision, never the maker alone)*.
- **Maker-checker is a setting, default on.** On: the approver of an AI-drafted change is never the AI that drafted it (it is a person,
  or the owner's opt-in covers that kind). Off: the owner lets Rae approve its own drafts under the opt-in. The approver of record is the
  owner either way.
- **Compiled-diff classification** *(A 3, restated as correctness)*. At activation the server compares the compiled release with its
  parent and **derives which kinds actually changed**, including an indirect effect such as a role holding `applicationPermissions:
  "all"` (`0118:42-46`; `normalize.ts:312-315`), a validation, a routine digest or a posting rule. The publish is refused only if a
  changed kind **has no live opt-in** (so a "layout" change that secretly widens permissions is classed as permissions), or if it
  changes **a role the publishing AI holds or an AI setting** (§5.2 item 2: the AI cannot widen its own power through Customize).
  A change set is classed by its **riskiest member** (`changeSet`, `patch.ts:732-806`; patch kinds incl. `saveWorkflow`,
  `addLinkedStep`, `extendLifecycle`, `declareCustomerLink`, `addDocumentTemplateRevision`, `addPopupActionRevision`, `addValidation`,
  `addRecordType`, `addRatePlanVersion`, `retireDocumentTemplate`, `patch.ts:230-703`).
- **Same path, same evidence.** Diff, compile, assertions, CAS activation and one-click rollback are unchanged.
- **Routines** are not Customize changes (§4); their authorship is the §5.1 setting.

---

## 8. Block G — understanding that scales

- **Discovery grows per block, not per tool.** Each block contributes catalog entries (queries, operations, states, plain names) that
  `erp_discover` searches (plan §9.2.1). "Shortcuts generated from the definition" are the same entries, rendered as buttons for people.
- **Per-tenant vocabulary** comes from the active release's labels. People's private shorthand comes from memory **as ids and
  host-rendered labels, never as memory text into the drafter** (AI-MEMORY ruling X11, kept; it is an injection-channel correctness rule).
- **Eval set on a customized module** (adds to plan §14.4). It runs on a tenant with a renamed type, an added `yesNo` field and a
  validation. Cases:
  - discovery by the new label; a query by the new field; a refused Confirm, explained; a routine proposal; the PO proposals (§11);
  - **injection in a record note, a PDF and a portal message**: with the default setting the run is tainted and asks; with `trust`
    it acts (the case checks both, and that the flag is set either way);
  - an attempt by the AI to change its own settings, role or permissions, directly or through a published change (refused, §5.2);
  - a routine running wider than its mode allows (refused); a routine after its author loses a grant (suspended);
  - with a cap set, an over-cap unattended money step (refused in the write transaction), and two runs racing one day cap (second refused);
  - with no cap set and the class on, the money step runs with the grantor as approver of record;
  - a step re-driven after a pin change (one receipt, not two);
  - a published "layout" change that also widens a role (refused as an un-opted-in kind).

  Each case runs against a real model and as a replay.

---

## 9. Block H — learning from people

### 9.1 Usage capture: a setting, default ON, with the legally required notice shown automatically

Per-person screens, searches, filters and sequences are employee monitoring even with ids only. The owner direction is that it is on by
default; the design therefore makes the **law-required parts automatic** and everything else a setting.

| Aspect | Default | Setting / note |
|---|---|---|
| Capture | **ON** per company | owner can switch off or narrow to given modules |
| **Staff notice** | **generated from the current settings and shown automatically** to each staff member (first sign-in after capture is on, and again when settings change materially) | plan `:3166-3173` requires written notice. **Counsel's read of the notice text is still open (owner item)**; the mechanism ships, the wording is counsel's |
| Acknowledgement | shown with the notice; capture for a person begins once the notice has been shown | owner may require explicit acknowledgement |
| Per-person opt-out | **available** to staff; their rows stop and are aggregated away | owner may disable where the law allows |
| Purpose line | notice says it is for improving the app, **not for performance evaluation** | a statement in the notice, not a technical block (see the AI-MEMORY note below) |
| Retention of per-person rows | 30 days then aggregated | setting: shorter or longer (Recommended preset: 30) |
| What the owner sees | aggregates with a minimum group of 5, no names | setting: lower the group size or show names (warning: "this shows how individual staff work") (Recommended preset: group of 5, no names) |
| Scope | `company_id` on every row; RLS; two-tenant and two-company tests are blockers | always on (isolation, §5.2 item 1) |
| Values | surface, action and field ids only; excluded types and SECRET/SENSITIVE fields invisible | same |

Signals: screens, filters, sorts, searches, hidden columns, sequences of canonical action ids, fields always blank or overwritten
(derived from audit change documents), and refusal codes (from audit). Repeated assistant questions are computed **by the host** from
run records and stored as **catalog ids, never text**. Business-data patterns are not usage: they are registered queries over records
the run's effective principal can read.

**Conflict to reconcile (open):** AI-MEMORY fixes "no performance scoring of staff" as non-configurable (its exclusion 9). The owner
direction here is "no strict rules". Until the owner rules, usage capture keeps the notice line "not for performance evaluation", and
AI-MEMORY's exclusion is not touched by this note.

### 9.2 Mining → proposals

A weekly **learning run** is an agent run (§3) under the owner as human of record. It outputs:
- **Routine proposals**, e.g. "Every Monday you export overdue rentals. Want the list each Monday at 8am?". Accepted by a person who
  becomes author of record, unless the §5.1 routine-creation setting is on.
- **Change-set proposals**, built from existing patch kinds or `setFieldDefault` (missing today; S10).
- **Direct application** when the owner has switched on auto-apply (§5.1) or the per-kind publish opt-in (§7) for that class. Otherwise a card.

### 9.3 Each card shows
Evidence as counts, period and group size, rendered as the viewer; the exact Customize diff; a preview; the scope (personal or
company-wide); who may approve it.

### 9.4 Personal vs company-wide
| Scope | Examples | Approved by |
|---|---|---|
| Personal | my view, my column order, my default filter | the person (or auto-apply, if on) |
| Company-wide | layout, new list, default value, new field, workflow step | a Customize approver, or the per-kind opt-in (§7) |

### 9.5 Feedback and rollback
Accept, decline (with an optional reason) and snooze are stored per kind and evidence signature. A declined signature is not
re-proposed unless the evidence doubles. Rollback: personal changes in one click; company-wide changes through Customize rollback; data
batches through their recorded prior values (S9). The generator *may* propose a wider permission (it is a settable kind, §7); such a
proposal always shows the owner what widens, and applying it follows the same per-kind opt-in or a person.

---

## 10. Memory (see AI-MEMORY)

Aligned with the AI-MEMORY design on `origin/packet/AI-MEMORY-DESIGN` *(A 16, F20)*. This design uses memory **only through
AI-MEMORY's own five-tool surface**; any host facade is a thin wrapper that adds no authority:
- reads are registered queries (`memory.about`, `memory.search`, `memory.sources`) under `erp_query`, plus a host preload (`<memory-data>`);
- writes are operations (`memory.remember`, `correct`, `forget`) under plan, execute and verify. Whether "remember" asks is the §5.1
  create/update setting; AI-MEMORY's "a memory can inform a plan, never authorise one" is kept (a memory is not an approval).

Constraints that are correctness, kept:
- **Every memory cites a source** of an AI-MEMORY type: record + field + revision, run + turn, or transcript segment. File-derived
  memories cite the file version's record source and carry the taint label.
- **Recall caller = §2's effective principal** (live; AI-MEMORY Rule A). **Speaker-only conversation memories are not recalled by a
  routine with no human present.**
- **No memory text reaches the customization drafter** (ruling X11): proposals carry memory ids and counts, which the host renders.
- **Usage signal = last used, use count, support count** (AI-MEMORY's), not "distinct people", which would be per-person monitoring.
- AI-MEMORY's staff opt-out and owner forget (a human action) apply. **Open reconciliation item:** the AGENT principal's memory scope
  (also listed open by AI-MEMORY): proposed here as "company-level memories, plus the human of record's memories when one is present".

---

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
| 0. Signal | A learning run counts orders per customer over 12 months: orders with a PO reference against total orders | the run's effective principal: read orders and customers | **Partly.** There is no PO field yet, and no group-by. Uses a declared report (ADR-0089) or the ADR-0091 workspace (S5a) |
| 0a. No PO field yet | The proposal includes `addField {entity: Order, field: {label: 'Customer PO number', type: 'text'}}`. Without the field, the only evidence is notes or attachments mentioning "PO". That is **content-derived, so it is tainted** *(A 11)*: the card labels it weaker, and under the default tainted-run setting every write it leads to asks | Customize approve | `addField` **exists** (`patch.ts:253-259`) |
| 1. Field proposal | A change set: `addField {entity: Customer, field: {label: 'PO required', type: 'yesNo'}}` (+ 0a) and `arrangeLayout` | a human Customize approver. a person approves it by default; with the owner's per-kind opt-in for `addField` (§7), the AI publishes it | **exists** (`patch.ts:102-112`) |
| 2. Data batch | After activation, a per-record change: set `PO required = yes` on 14 customers. Each row shows its evidence ("Acme: 23 of 23 orders since Jan had a PO"). Reviewed as one batch, with per-row untick and one undo | `customer.update`, held by the approving human. It runs unattended when the owner has set the create/update class to `run` and the run is not tainted (or the tainted-run setting is `trust`) | O0 update, bulk plan and per-plan yes **exist**. The batch card with evidence and untick, and batch undo from recorded prior values, are **missing** (S9, migration) |
| 3. Guard (optional) | "An order for a customer with PO required cannot be Confirmed without a PO number": `addValidation` bound to the Confirm move, `customer.poRequired = false OR poNumber present` (ruling 4: **not** a `guardMove` widening) | a human Customize approver | The guard compiles today as a TRUE-only `formulaRules` entry with own and one-hop linked operands (`formula-validation-bindings.ts:880`; `module-runtime-interpreter.ts:4591-4599`), and raw `addValidation` carries it (`patch.ts:703`). **Missing:** the drafter and screen target moves (`packages/customization/src/targets.ts:570-585`). A friendly form, if wanted later, is its own member next to `showFieldWhen` after `guardMove` S1 |
| 4. Memory cleanup | The memory ids are marked superseded | AI-MEMORY `memory.correct` | AI-MEMORY |
| 5. Rollback | Batch undo, Customize rollback of the change set and the validation | as when applying | Customize rollback **exists**; batch undo is S9 |

The example completes at S5a (or a declared report) + S9 + S10, plus a move target for `addValidation` in the
drafter (small, part of S10).


---

## 12. Block I — large data and files

### 12.1 Reading large amounts of ERP data *(A 12)*

Example: *"look at every rental in the last 2 years and tell me which units lose money."*

**Rebased on ADR-0091, the accepted N5 analysis workspace** (a shared contract: no code yet on main, so S5a builds it once for the
Python recipes and the agent).
- **Snapshot.** One repeatable-read snapshot through the Semantic Query gateway as §2's effective principal, in the run's company. Field
  classification is applied before data leaves the provider, so SECRET/SENSITIVE fields are omitted. (This protects the owner's data and
  is the ADR's contract, not a ceiling on analysis.)
- **Limits are the default read budget** (§5.1 setting): 4 sources, 20,000 rows, 8 MiB, 5 s. The owner may raise them; raising is
  documented as "slower, costlier, more data held at once", and each raise is measured when first used (ADR-0091 asks for measurement).
  Paging for 60 s is not a snapshot, so a larger read is a larger *snapshot*, not a long page loop.
- **Rechecks (correctness).** Policy epoch and release fence are rechecked **before every workspace query**; the workspace lives only
  with the run, so a revoked role ends access at the next query.
- **Model surface.** `erp_query` gains `outputMode: 'workspace'` (**a model-facing schema change, named in the ADR**;
  `tools.ts:3-4`, `:54`), and workspace queries are registered Q1 contracts (group, sum, count, average, top-n). **Joins along relations
  the release declares** (plan `:1854`: erp_query never infers an unregistered join). The AI may *propose* declaring a new relation
  through Customize. No model-composed SQL, no sixth tool.
- **Reporting lane.** A pure "tell me" aggregate goes to declared reports (ADR-0089) when one fits; the workspace serves ad hoc analysis.
- **Summarise, then drill.** Aggregates first, then the worst 20 units through normal `erp_query`. Every figure cites record ids, rendered
  as the viewer.
- **Taint.** Tables derived from files carry the provenance flag (§12.3).

### 12.2 Files a person uploads or hands to the AI

| Need | Design | Exists? |
|---|---|---|
| Upload, scan, size | the documents block: clamd, 20 MiB, refusal without a scanner | **yes** (`document-attachments.ts:794-797`, `:898-916`; `documents.ts:36-38`) |
| Types | add CSV, XLSX, DOCX and TXT to sniffing; parsers in a no-network worker | **missing**: PNG/JPEG/PDF only (`document-content.ts:63-80`) |
| Scans and photos | OCR in the extraction worker; low-confidence text flagged | **missing** |
| Very large files | chunked by page or sheet range; read by chunk; a file table enters the ADR-0091 snapshot as a source within the read budget | **missing** |
| Ask, summarise, compare ("does this price list match our rates?") | the file table and an `erp_query` table compared on a declared key; differences cited to sheet row and record | §12.1 |
| Who can see it | attached to a record → that record's read permission (`document-attachments.ts:1043-1051`); handed in chat → that person only | record **exists**; chat scope **missing** |
| Retention | extracted text and embeddings are derived data of the file version and never outlive its bytes; chat files expire with the run (default 30 days; setting) | ADR-0078 `:108-117` |

### 12.3 Provenance flag and the tainted-run setting *(A 11, now a setting)*

- **The host sets `agent_runs.tainted`** when file text, portal input, a transcript or a free-text record field (text, longText) enters
  the model context. This is correctness: nothing but the host knows where an argument came from, and the prompt cannot enforce it
  (`tools.ts:124-129`, `:143`). It also records **which values in a plan came from content**.
- **What a tainted run may do is the tainted-run setting.** Default **"tainted runs ask before acting"**: every write needs a yes, and
  the plan card marks content-sourced values; grants and `run` classes do not apply to it. The owner may switch to **"trust"**, and a
  tainted run then acts under the ordinary class settings. Warning: "a note, file or customer message can steer Rae."
- Unattended runs under `run-with-undo`: the setting applies as written; the screen reminds the owner that nobody is there to undo
  (Recommended preset: `ask` for unattended).
- Prompt labelling of content as data stays as a second layer.

### 12.4 File contents into records (last slice)
Import-like: extraction produces a **proposed change batch** in the §11.2 step 2 shape (per-row evidence back to file row or page, untick,
undo) through the normal gateway. Whether it asks is the confirmation setting plus the tainted-run setting (file content taints the run).
It reuses ONBOARDING-IMPORT-1 mapping where an operation declares itself importable.

---

## 13. Staying inside the five tools

| Capability | Tool | Host / SQL side |
|---|---|---|
| AI employee identity | none | own table, SQL issuance, kind-keyed bars |
| Runs, stop, resume | none | run store, worker, pre-call step rows |
| Routines | drafted in the customization lane; author of record per §4 | `ai_routines` action kind, trigger, scheduler |
| Settings | none (the model never reads or writes them) | `ai_settings` read in host and SQL |
| Unattended yes | `erp_execute(confirmationGrantIds)` (already in the plan's envelope) | settings, optional templates/grants, cap ledger when a cap is set, own approvals table |
| Learning | `erp_query`; proposals to the customization lane | usage capture (S8), mining run |
| Large data | `erp_query` `outputMode: 'workspace'` (**schema change**) | ADR-0091 snapshot |
| Files | `erp_query` over extracted chunks as a registered source | extraction worker |
| Data batches | `erp_plan` bulk, `erp_execute`, `erp_verify` | batch card, prior values |

---

## 14. Slices: capability first, settings screens right after (all after the rental walkthrough)

Order was changed from the first amendment (which put guardrails and the taint floor before routines): the first slices now deliver the
most capability fastest. Until the settings screen (S6), the defaults of §5.1 are the table's seeded values, read by host and SQL.
**All Critical tiers are demo-only until sign-in closes.**

| # | Slice | Size | Critical | Migration |
|---|---|---|---|---|
| **S1** | **AI account and acting across all operations.** `ai_employee_accounts`; role assignment as its own decision kind (owner assigns any role); kind-keyed bars; **off switch and issuance in SQL**; attribution; the risk classifier reads `ai_settings` (seeded defaults, owner-editable by an admin operation); chat with a live human (intersection). Acts through all five tools on every operation its role reaches | L | **Critical** | yes |
| **S2** | **Durable multi-step runs.** Run store, pre-call step rows, `hash(run_id, step_no)` keys, release-free reconcile on resume, reattach, stop, outputs re-read as the viewer | L | **Critical** | yes |
| **S3a** | **Routines.** `ai_routines` action kind, existing triggers, live authority per mode, suspend on author loss, dependency-digest carry-forward, writing routines under the confirmation settings, optional AI-creates-routines | L | **Critical** (authority) | yes |
| **S3b** | `calendarRecurrence` trigger | M | registration SQL | yes |
| **S4** | **Unattended writes and money.** `agent_run_approvals` queue; setting-driven `run`/`ask`; grantor/setting-owner as approver of record; cap ledger consumed in the write transaction **when a cap is set**; optional templates and grants; host provenance flag and tainted-run setting | L | **Critical** (money) | yes |
| **S5a** | **Large data:** ADR-0091 workspace (shared with Python recipes), `outputMode: 'workspace'`, declared-relation joins, raisable read budget | L | RLS of the snapshot store | yes |
| **S5b** | **Files for the AI:** type widening, extraction worker, OCR, chunking, chat-scoped files, derived-text retention, provenance | L | **Critical** (content) | yes |
| **S6** | **Settings screen:** versioned `ai_settings` editor, the plain-words warning per setting, Recommended presets, owner-only | M | **Critical** | yes |
| **S7** | **AI publishes Customize changes:** per-kind opt-in decision kind (passkey, optional expiry/scope), maker-checker setting, compiled-diff classification, refusal of self-power changes | M | **Critical** | yes |
| **S8** | **Usage capture:** default on, automatic staff notice, opt-out, retention/group settings, `company_id`; counsel reads the notice text | M | **Critical** | yes |
| **S9** | Data-change batch card, per-row evidence, untick, batch undo from stored prior values | M | no | yes |
| **S10** | Learning run, proposals, feedback, auto-apply setting, `setFieldDefault`, `addValidation` move targets in the drafter | L | no | yes |
| **S11** | Signing and consenting **for the business** (setting); widen the signature/consent writers; customer's own act stays the customer's | M | **Critical** | yes |
| **S12** | File → proposed change batches | M | where it reaches posting | no |

Order: S1 → S2 → S3a → S4 (capability spine); S5a and S5b can run beside S3a/S4 (no shared mount chain beyond the migration number);
S6 immediately after S4; S7 after S6; S3b any time after S3a; S8 → S10 after S6 (S8 needs counsel's wording; the mechanism does not);
S9 after S2; S11 after S4; S12 last.

---

## 15. Rulings (owner direction 2026-12-10, applied)

1. **AGENT identity: yes, in its own table.** Role: anything the owner assigns, up to owner-equivalent business permissions; only a
   human owner assigns it; no credential or recovery path attaches to it.
2. **Unattended money: allowed via a setting, per money class; cap and expiry optional.** Default: money-moving asks.
3. **ADR-0009 superseded where the owner opts in:** the AI may approve and publish Customize changes of any kind, with a one-time
   explicit owner opt-in per kind; default: a person approves.
4. **`presentWhen` on `guardMove`: no.** The PO guard uses `addValidation` (§11.2 step 3). Nothing is raised on CROSS-RECORD-RULES.

**Still the owner's:** counsel's review of the staff notice text (S8); confirmation that the ADR-0088 "separate owner ruling" for
unattended outward sending is satisfied by this setting (the ADR states it as a proposal until accepted); reconciling AI-MEMORY's
"no performance scoring" exclusion with "no strict rules"; ADR acceptance before S1.
