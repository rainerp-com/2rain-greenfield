# ADR-XXXX: AI employee principal, governed autonomy and standing class approval for AI-drafted customization

Date: 2026-12-10 (amended the same day after the design read)
Status: Proposed (assign the number at acceptance)
Tier: Critical (review per `review-tiers`)
Design: [AI-EMPLOYEE](../design-notes/AI-EMPLOYEE.md) · Read: [AI-EMPLOYEE-design-read](../execution/reviews/AI-EMPLOYEE-design-read.md)

## Amends (named in full, amendment 14)

- **ADR-0009** `:43-45`: the customization lane still cannot approve or activate. This ADR adds that a *human's*
  standing class approval may activate AI-drafted change sets of a closed allow-list (decision 5). The rest of
  ADR-0009 stands: five tools, prohibited paths, and the model never selecting authority. One **model-facing schema
  change** is named here: `erp_query.outputMode` gains `'workspace'` (`packages/operations-agent/src/tools.ts:54`).
- **Plan** `:1841-1844` (§9.1, lanes) for the same point, and `:3398-3403` ("Before N5 it never happens"). Unattended
  confirmation-class execution becomes possible under an owner grant (decision 4). Plan §2.3 `:282` stays as the
  default: with no grant, nothing high-risk runs unattended.
- **ADR-0081** (staff sign-in and decision authority): two new decision kinds, "assign a role to an AI employee" and
  "standing class approval". Every decision bar is keyed on principal kind: the actor must be a HUMAN staff account.
- **ADR-0073** (workflow isolate and authority): a routine is a new workflow action kind, "start an agent run", with
  its own definition table and the live author intersection. Scheduler enablement stays ADR-0073's decision.
- **ADR-0091** (analysis workspace): the agent becomes a second consumer of its snapshot contract and limits.
- **ADR-0088** (communications and reminders): routine output is in-app only. Unattended outward sending remains
  under ADR-0088's separate owner ruling and is never grantable here.

## Context

On 2026-12-10 the owner asked that the AI "do everything in the app … be an employee, set routines … (allow to set
guardrails or remove them)" and "change the app to best suite people usage patterns". On `main`, the audit schema
already carries `AGENT` principals and delegation (`db/migrations/0006_trust_substrate.sql:102-136`), but agent
writes are recorded as the human (`packages/postgres-provider/src/serving-gateways.ts:941-955`). Conversations are in
process memory only (`apps/api/src/assistant-endpoint.ts:2-4`). Money already requires a human of record
(`packages/postgres-provider/src/ledger-capability-executor.ts:326-332`). Customize approval in signed-in mode
requires a passkey-proved staff decision (`db/migrations/0055_staff_decision_proofs.sql:13-28`, `:294-313`).

## Decision

1. **AI employee principal.**
   - An AI employee lives in its own table (`platform.ai_employee_accounts`), not `staff_accounts`. It has principal
     kind `AGENT`. No credential, invitation or recovery path can ever attach to it.
   - Its authority is **live role(AI) ∩ live grants of a human of record ∩ the run's company**. The human of record is
     the person chatting with it, or the routine's author. Authority is checked on every gateway call.
   - The kill switch and principal issuance are enforced in SQL.
   - It can never hold owner, `manageStaff`, approver or any decision authority. Acting-for-a-person mode is unchanged.
2. **Durable agent runs** are their own release-pinned records, at the four levels of plan §9.4.
   - The step row and its key, `hash(run_id, step_no)`, are written before each gateway call.
   - On resume, every in-flight step is reconciled through the release-free receipt key before the model continues.
3. **Guardrails are tenant policy in two tiers.** A HUMAN with `ai.policy.manage` may tighten or remove the adjustable
   tier. A money cap may be lowered, never removed. The fixed floor cannot be removed by anyone:
   - authority never above role or human of record;
   - tenant and company isolation;
   - full audit with a human of record;
   - gateways only, with five tools;
   - a kill switch;
   - never signs, consents, collects a card or sends outward messages;
   - never changes its own guardrails, role, permissions, routines, grants or templates;
   - content is data, enforced by a host taint flag: a tainted run uses no grant and every write asks;
   - unattended runs never use "run with Undo";
   - money keeps a human of record;
   - no proposal that weakens guardrails or permissions;
   - no physical purge.
4. **Unattended confirmation** resolves in this order: a plan template, then an owner autonomy grant, then the
   approval queue (its own table).
   - Templates and grants are HUMAN-created. They have an expiry of at most 90 days, are pinned to a release
     dependency digest and are revocable at the next write.
   - The grantor is recorded as the approving human on every write. The cap is a ledger row consumed in the write
     transaction.
   - Tainted runs cannot use them.
   - Money starts with one named class. Signing, consent, card collection and outward sends are never grantable.
5. **AI-drafted customization: the AI is the maker, a human is the checker.** An AGENT principal is never an approver.
   - The owner may give a **standing, passkey-proved class approval** with an expiry. Under it, AI-drafted change sets
     activate without a per-change click, and the owner is recorded as the approving human on each release.
   - Eligible classes are a **closed allow-list**: `arrangeLayout`, `saveListView` and help text. A change set is
     classed by its riskiest member.
   - The server refuses activation unless these are byte-identical to the parent in the compiled release: role-catalog
     grants, approvals, validations, workflows and routine digests, lifecycle, posting, templates and consent
     projections.
6. **No sixth tool.** Large-data reads use `erp_query` `outputMode: 'workspace'` over the ADR-0091 snapshot, with its
   limits, rechecks before each query, and joins only on declared relations. Files are scanned document chunks read
   through the same tools.

## Consequences

- The owner can delegate real work. Every action is attributable to "AI employee Y (asked by / routine by X)" and has
  a human of record.
- New Critical SQL: the AI account table, kind-keyed bars, issuance and the kill switch, the routine action kind, the
  cap ledger, the standing class approval and the compiled-diff check.
- Everything stays demo-only until sign-in closes and the scheduler is enabled under ADR-0073.

## Enforcement (one discriminating red each, AGENTS.md §5)

Each of these must be refused unless noted:
- An AGENT principal changes its own policy, role, membership, routine, grant or template.
- An AGENT principal appears as an approver of anything.
- A routine runs wider than its author, or after the author lost the grant.
- An AI-published change set alters role grants or any routine digest.
- A change set outside the allow-list activates without a per-change human.
- A step re-driven after a pin change. Must produce one receipt, not two.
- Two runs race one day cap. The second must be refused in the write transaction.
- A tainted run uses a grant. Must be queued.
- An AI account receives an invitation, a credential or the owner role.
- The kill switch is set mid-run. The next write must be refused in SQL.
- An unattended money write has no approving human.
