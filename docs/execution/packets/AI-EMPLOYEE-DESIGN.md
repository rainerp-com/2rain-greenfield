# AI-EMPLOYEE-DESIGN · The assistant as a governed AI employee: runs, routines, guardrails, learning, large data, files

Status: DESIGNED
Design only, no product code, no migration · tier: none (docs) · Critical paths touched: none · stops: none in this packet.
Base `origin/main` `506750fd`. Design note `docs/design-notes/AI-EMPLOYEE.md`. Proposed ADR
`docs/decisions/ADR-XXXX-ai-employee-principal-and-governed-autonomy.md` (status Proposed; supersedes ADR-0009 in part).
Side track: nothing here delays the rental walkthrough; every slice starts after it.

## Summary
The AI gains an identity (an AI employee account, `AGENT` principal, role like a person), persistence (durable run
records) and a schedule (routines on the existing workflow substrate). It gains no new power: five tools, two
gateways, the same Customize lane. Guardrails are tenant policy in two tiers: an adjustable tier the owner can tighten
or remove, and a fixed floor nobody can remove. Learning produces evidence-backed proposals only.

## Claims (verified on main, file:line in the note's section 1)
- Agent writes are attributed today as the human on channel AGENT (`serving-gateways.ts:941-955`). The AGENT kind and
  delegation columns exist but are unused (`0006_trust_substrate.sql:102-136`).
- Conversations, plans and approvals live in process memory only (`assistant-endpoint.ts:2-4`, `:171`).
- Durable runs, journal, idempotency and release pins exist for workflow bodies only (0036, `workflow-execution.ts`).
- Triggers exist for "enters state S" (`schemas.ts:3582-3588`), date-relative and condition. There is no calendar recurrence (`:3611`).
- `customization-service.approve` has no agent refusal. Protection is the endpoint's shape (`assistant-endpoint.ts:110-123`).
- `erp_query` has no group-by. Its limit is 100 (`session.ts:1166`). Files accept PNG, JPEG and PDF only (`document-content.ts:56-89`).
- There is no usage capture, no customer PO field and no default-value patch kind.

## Slices (sizes and Critical markers in note section 14)
S1 AI employee principal + policy table (L, Critical, migration) · S2 durable runs (L, Critical, migration) ·
S3 guardrails screen + floor (M, Critical) · S4 routines + calendar trigger (L, migration) · S5 unattended
confirmation (L, Critical, migration) · S6 AI publish switch + approve refusal (M, Critical) · S7 usage capture (M,
Critical, migration) · S8 analysis workspace (L, migration) · S9 data-change batch card (M) · S10 learning proposals (L) ·
S11 files for the AI (L, Critical, migration) · S12 file → change batches (M, deferred with imports).

## Test it yourself (after S1-S4)
Create "Rae (AI)" with the Rental desk role. Ask it to remind every overdue rental's customer, close the browser,
reopen, and watch it finish. Set "every weekday 7am list overdue rentals for me". Try to make Rae change its own
guardrails: it refuses.

## Decisions (one line each)
- D1 AI employee = staff account kind `ai`, principal `AGENT`; authority = role ∩ delegator when a human starts the run.
- D2 Agent runs are their own durable record, not workflow bodies; they reuse the claim, idempotency and pin patterns.
- D3 Routine = workflow trigger whose action starts an agent run; `calendarRecurrence` is the one new trigger.
- D4 Large data via `erp_query outputMode:'workspace'` + registered workspace queries; no sixth tool, no code sandbox.
- D5 Customization publish by AI is per-class and owner-switchable; never for permissions, money, consent or guardrails.
- D6 Memory storage is AI-MEMORY's; this design fixes only the `AiMemory` interface (note section 10).

## Open (owner, STOP (a)/(d))
Identity ruling for the `AGENT` account kind (S1) · whether any money class may ever be unattended (S5) · ADR
acceptance (S6) · `presentWhen` guard requirement to raise on CROSS-RECORD-RULES.
