# ADR-XXXX: AI employee principal, governed autonomy and owner-switchable customization publish

Date: 2026-12-10
Status: Proposed (assign the number at acceptance)
Tier: Critical (review per `review-tiers`)
Supersedes in part: [ADR-0009](ADR-0009-in-app-agent-tool-boundary.md), the sentence "The customization lane may
propose semantic patches and candidates but cannot approve or activate them" (`:43-45`), and the implicit rule that
an agent run always executes as the requesting human. Every other part of ADR-0009 stands: the five tools, the
prohibited paths, and the model never selecting authority.
Design: [AI-EMPLOYEE](../design-notes/AI-EMPLOYEE.md).

## Context

On 2026-12-10 the owner asked that the AI "do everything in the app … be an employee, set routines … (allow to set
guardrails or remove them)" and "change the app to best suite people usage patterns". Three facts on `main` make the
request possible to meet without new kinds of power:

- The audit schema already carries `AGENT` principals and delegation evidence (`db/migrations/0006_trust_substrate.sql:102-136`), but nothing issues them. Agent writes are recorded as the human (`packages/postgres-provider/src/serving-gateways.ts:941-955`).
- The workflow substrate already provides durable runs, a journal, per-step idempotency and release pinning (`db/migrations/0036_workflow_substrate.sql`, `packages/postgres-provider/src/workflow-execution.ts:251-260`, `:859-872`).
- Customize already separates propose, approve and activate (`packages/postgres-provider/src/customization-service.ts:1331`, `:2228`, `:2394`). The agent is kept out of approve only structurally (`apps/api/src/assistant-endpoint.ts:110-123`).

## Decision

1. **AI employee principal.** A tenant may create AI employee accounts: staff accounts of kind `ai` with principal kind
   `AGENT` and no sign-in. Roles are assigned to them as to people. Authority is the assigned role, intersected with
   the delegating human's authority when a human starts the run. Acting-for-a-person mode remains and is unchanged.
   An AGENT principal never holds decision authority over memberships, roles, policies or approvals of its own work.
2. **Durable agent runs** are their own release-pinned records, at the four levels of plan §9.4, with per-step
   idempotency, and with stop, resume and per-step audit.
3. **Guardrails are tenant policy in two tiers.** The adjustable tier may be tightened or removed by a person holding
   `ai.policy.manage`. The fixed floor cannot be removed by anyone:
   - authority never above role;
   - tenant and company isolation;
   - full audit;
   - writes only through the governed gateways with the five tools;
   - a kill switch;
   - no signing or consenting for a customer;
   - no change to its own guardrails, role or permissions;
   - content is data, not instructions;
   - money-moving and e-signing keep a human confirm unless the owner grants that class with a cap and an expiry;
   - no proposal that weakens guardrails or permissions;
   - no physical purge.
4. **Unattended confirmation** resolves in this order: a pre-approved plan template, then an owner autonomy grant per
   class (plan §12.8), then the approval queue. With no grant, the plan §2.3 exclusion of unattended high-risk
   autonomy holds.
5. **Customization publish is owner-switchable per change class.** The default is unchanged: a person approves and
   activates. The owner may let a named AI employee approve and activate change sets of ticked classes that the AI
   itself drafted from an accepted proposal or a person's request. The following are never AI-publishable:
   - permission and role changes;
   - approval requirements;
   - posting, tax and money declarations;
   - signature and consent;
   - retiring or storage-destructive changes;
   - guardrails.

   `customization-service.approve` enforces this as a service check (maker-checker, as at
   `release-approval-service.ts:670-683`), not only through the endpoint's shape. Diff, compile, assertions, CAS
   activation and one-click rollback are unchanged.
6. **No sixth tool.** Large-data reads use an `erp_query` `outputMode: 'workspace'` into a bounded host workspace,
   queried by registered workspace queries. Files are read as extracted, scanned document chunks through the same
   tools.

## Consequences

- The owner can delegate real work, while every action stays attributable to "AI employee Y" or "AI (on behalf of X)".
- An owner can loosen the adjustable tier to "none", which moves risk to the owner's explicit setting. The screen
  states the consequence in one sentence.
- New Critical surfaces appear: identity kind, policy reads at execute, autonomy grants, and the approve refusal. Each
  needs one discriminating red (AGENTS.md §5).
- Plan §2.3 is not amended: unattended high-risk autonomy stays off unless the owner grants it per class with caps.

## Enforcement

- The boundary test keeps the five tools (`packages/dev-tooling/src/architecture-boundaries.ts:566-586`).
- New reds:
  - an AGENT principal changes its own policy, role or membership (refused);
  - AGENT approves a non-ticked change class (refused);
  - AGENT approves a change set it did not draft (refused);
  - an unattended money step without a capped grant (queued, not executed);
  - a role ∩ delegator intersection is wider than either side (refused);
  - a file-borne instruction triggers a write without a yes (refused).
