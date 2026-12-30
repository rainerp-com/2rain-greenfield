# ADR-0095: AI employee principal, owner-controlled autonomy settings and owner-opted AI publishing of customization

> **Historical; see [AI-EMPLOYEE-S1](../execution/packets/AI-EMPLOYEE-S1.md), the only slice built.** Never accepted: the status stays Proposed, and the number 0095 is provisional. The owner has not decided whether this continues; nothing here is a promise.**
>
> Carried by NOTES-CARRY-1 from `packet/AI-EMPLOYEE-DESIGN` `318698152`. The text below is as written then: its status,
> line numbers and plans are not current. Records and reviews it names may exist only on that branch.

Date: 2026-12-10 (amended twice the same day: after the design read, then by the owner direction below)
Status: Proposed (assign the number at acceptance)
Tier: Critical (review per `review-tiers`)
Design: [AI-EMPLOYEE](../design-notes/AI-EMPLOYEE.md) · Read: [AI-EMPLOYEE-design-read](../execution/reviews/AI-EMPLOYEE-design-read.md)

**Governing principle (owner, 2026-12-10, verbatim):** "dont place strict rules, make the ai as capable as possible then after i can
figure it out later". Maximum capability; every limit is a setting the owner controls, each with a plain-words risk warning and a
documented Recommended preset. Six always-on protections exist, and each protects the owner rather than limiting the AI.

## Amends (named in full, amendment 14)

- **ADR-0009** `:43-45`: **superseded where the owner opts in.** The customization lane could "propose but not approve or activate".
  Now the AI may approve and publish a change of any patch kind when the owner has made a one-time, explicit, passkey-proved opt-in for
  that kind (decision 5). Default is unchanged: a person approves. The rest of ADR-0009 stands (five tools, the model never selecting
  authority). One **model-facing schema change** is named: `erp_query.outputMode` gains `'workspace'` (`packages/operations-agent/src/tools.ts:54`).
- **Plan** `:1841-1844` (§9.1 lanes) for the same point, and `:3398-3403` ("Before N5 it never happens"): unattended confirmation-class
  execution, **including money**, becomes possible when the owner switches the class on (decision 4). Plan §2.3 `:282` stays as the
  default: with no setting switched on, nothing money-moving runs unattended.
- **ADR-0081** (staff sign-in and decision authority): new decision kinds "assign a role to an AI employee", "per-kind publishing opt-in"
  and "AI settings change". Decision bars are keyed on principal kind: a decider is a HUMAN staff account, or an AGENT acting under a
  recorded owner opt-in row. No AI can change the settings, role or permissions that govern itself.
- **ADR-0073** (workflow isolate and authority): a routine is a new workflow action kind, "start an agent run", with its own definition
  table and live per-call authority. Scheduler enablement stays ADR-0073's decision.
- **ADR-0091** (analysis workspace): the agent is a second consumer of its snapshot contract; its limits are the default read budget, and
  the owner may raise them.
- **ADR-0088** (communications and reminders): ADR-0088 requires a separate owner ruling for unattended outward sending. This ADR
  proposes that the owner's 2026-12-10 direction is that ruling, delivered as a setting (default: asks before sending anything outside
  the company). Acceptance of this ADR confirms or rejects that reading.

## Context

On 2026-12-10 the owner asked that the AI "do everything in the app … be an employee, set routines … (allow to set guardrails or remove
them)" and then "dont place strict rules, make the ai as capable as possible". On `main`, the audit schema carries `AGENT` principals and
delegation (`db/migrations/0006_trust_substrate.sql:102-136`) but agent writes are recorded as the human
(`packages/postgres-provider/src/serving-gateways.ts:941-955`). Conversations are in process memory only
(`apps/api/src/assistant-endpoint.ts:2-4`). Money requires a human of record
(`packages/postgres-provider/src/ledger-capability-executor.ts:326-332`). Customize approval in signed-in mode requires a passkey-proved
staff decision (`db/migrations/0055_staff_decision_proofs.sql:13-28`, `:294-313`).

## Decision

1. **AI employee principal.** Own table `platform.ai_employee_accounts`; principal kind `AGENT`; no credential, invitation or recovery
   path. **Its role is whatever the owner assigns, up to full owner-equivalent business permissions;** only a human owner assigns it.
   Authority is checked **live on every gateway call**: live role(AI), the human of record's live grants where the mode intersects (the
   default for chat and routines), the run's company. A routine may be given the AI's full role by setting. Kill switch and issuance are
   enforced in SQL.
2. **Durable agent runs** are release-pinned records at the four levels of plan §9.4. The step row and its key `hash(run_id, step_no)` are
   written **before** each gateway call; on resume every in-flight step is reconciled through the release-free receipt key.
3. **Everything is a setting; six protections are always on.**
   - *Settings* (owner only; versioned; plain-words warning each; Recommended preset documented): confirmation per risk class (default:
     the AI acts within its role without asking, except it asks before money-moving and before sending anything outside the company);
     unattended money per class; money, record-count and spend caps and expiry (optional); modules; quiet hours; read budget; per-kind
     AI publishing of Customize changes; maker-checker (default on); learned-proposal auto-apply; AI-created routines; routine authority;
     usage capture (default on, with the staff notice shown automatically); tainted-run handling (default "ask", option "trust"); signing
     for the business; unattended outward send; the AI's role.
   - *Always on:* (i) tenant and company data isolation; (ii) the AI cannot change its own settings, role or permissions, only a human
     owner can and it may propose; (iii) a full audit log of every AI action and who or what authorised it; (iv) an off switch; (v) writes
     go through the app's normal gateways and five tools, which is how actions are checked, logged and undone and not a capability limit;
     (vi) the AI never signs or consents *as the customer* (it may for the business if the owner grants that).
4. **Unattended confirmation** follows the class setting: `run` executes, `ask` goes to the person present or to the AI's own approvals
   table. **The owner who set the class to `run`, or the grantor of a grant or template, is recorded as approving human on every write**
   (money SQL requires one). **When a cap is set, it is a ledger row consumed in the write transaction.** Templates and grants are
   optional narrowing instruments; expiry is optional. A host-computed provenance flag marks a run tainted when file text, portal input,
   a transcript or free-text record content entered its context; by default a tainted run asks before every write, and the owner may
   switch to "trust".
5. **AI-drafted customization: default a person approves; per-kind owner opt-in lets the AI publish.** The opt-in is a one-time,
   explicit, passkey-proved owner decision per patch kind, for **any** kind including permissions and roles, with optional expiry and
   scope, and the owner is recorded as approver of record on every release it lets through. Maker-checker is a setting (default on). At
   activation the server derives the kinds that **actually changed** from the compiled diff (including indirect widening such as
   `applicationPermissions: "all"`) and refuses the publish only if a changed kind has no live opt-in, or if it alters a role the
   publishing AI holds or any AI setting.
6. **Routines** are an action kind with their own table. Default: the AI proposes and a person accepts and is author of record; a setting
   lets the AI save routines itself with the switching owner as author of record. Default authority is the author's live grants ∩ the AI's
   role; a setting gives the routine the AI's full role. A dependency digest carries a routine forward across releases when unchanged.
7. **No sixth tool.** Large-data reads use `erp_query` `outputMode: 'workspace'` over the ADR-0091 snapshot, rechecked before every
   query, joins on declared relations. Files are scanned document chunks read through the same tools.

## Consequences

- The owner can delegate real work, including unattended money, and tighten later. Every action is attributable to "AI employee Y
  (asked by / routine by / under setting of X)".
- New Critical SQL: the AI account table and settings, kind-keyed bars, issuance and off switch, the routine action kind, the cap
  ledger (when a cap is set), the per-kind opt-in decision and the compiled-diff classification.
- A wide-open configuration is the owner's explicit choice and is visible on the settings screen with its warnings.
- Everything stays demo-only until sign-in closes and the scheduler is enabled under ADR-0073.

## Enforcement (one discriminating red each, AGENTS.md §5)

Each is refused unless noted:
- An AGENT principal changes its own settings, role or permissions, directly or through a published change.
- A routine runs outside the authority its mode allows, or after its author lost a grant (default mode).
- A published change touches a kind with no live opt-in (including a "layout" change that also widens a role).
- A step re-driven after a pin change produces one receipt, not two.
- With a cap set, two runs race one day cap: the second is refused in the write transaction.
- With no cap set and the class on, an unattended money write runs and records the owner as approving human; with no approving human it is refused.
- A tainted run under the default setting asks before writing; under "trust" it proceeds. The flag is set in both.
- An AI account receives an invitation, a credential or a recovery path.
- The off switch set mid-run: the next write is refused in SQL.
- The AI signs or consents as a customer: refused.
- Another tenant's or company's data is read by a run: refused.

## Ruling of 2026-12-29 on sending (AI-SEND-1)

This ADR waited for the owner's ruling on sending with nobody there. The owner, 29 December 2026: the AI sends messages to customers and to staff "by itself. Built that way for customers and staff; a company can add limits." So:

- The default proposed above, "it asks before sending anything outside the company", does not hold for the assistant of a signed-in person: without a limit of the company it sends, also when nobody is in the chat. A limit "only when nobody is in the chat" is there for a company that wants it.
- The assistant acts as the person of its chat, with their rights of that moment. If they do not work there any more, nothing goes.
- An AI employee with an account of its own is not meant: it sends nothing, as before. The status of this ADR stays Proposed.
- Built is slice 1 alone: messages in the program to colleagues ([ADR-0088](ADR-0088-governed-communications-and-reminders.md), amendment of 2026-12-29).
