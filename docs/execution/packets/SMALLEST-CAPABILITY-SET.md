# SMALLEST-CAPABILITY-SET · the fewest reusable capabilities for 80% of target applications

Status: Built (merged at 80c2c2a83); integrated batch-242 verification in progress.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50264877820
Design only, no product code, no migration · tier: none (docs) · Critical paths touched: none · stops: none.
Base `origin/claude/batch-240` `3071170a5`. Note: `docs/design-notes/SMALLEST-CAPABILITY-SET.md` (≤ 400 lines).

## Summary (≤ 20 lines)
- **What exists today.** There are 66 Customize change kinds (`packages/customization/src/patch.ts:722-789`). 60 of
  them can be drafted by the AI, and 6 carry dated exceptions (`ai-draft-kinds.ts:580`). Five discovery records
  exist (`test/unit/*-discovery.test.ts`). The protected engines are booking, stock, billing/docgen, open-item and
  ledger posting, the workflow sandbox and reports.
- **What is missing.** Most kinds are one closed shape per business case, so they do not combine:
  - Rate plans bill only `agreedInterval|bookingPossession` (`billing-binding.ts:77-79`).
  - Expressions have no conditional (H31).
  - An approval forbids stock on the same record (H25, S08).
  - Gathering onto one invoice is refused (`apply/document-generation.ts:318`).
  - Built-in records cannot be linked to (C05, L69).
  - Nothing sends a message (H44).
  - Only the AI can author workflows (`customize-screen.ts:1308`).
- **Slice built here.** Nine capabilities: calculations, document from source (with billing folded in), resource
  allocation, inventory use, posting rules, triggers and actions, sandboxed logic, reporting by dimension, and party
  communication. The note maps every one of the 66 kinds onto them and scores 40 requirements from the five
  industries:
  - Today: 6 Yes, 5 JSON-only, 29 No.
  - After the 14 in-flight packets: 28.
  - After five new packets: 40 on paper, 38 firm.
- **Follow-ups listed, not built:** travel time and route optimisation, hours of service, card acquiring, and a
  time-of-day field.

## Claims
- Billing is not a separate capability. It is document from source with an invoice target, plus a calculated price,
  plus a posting rule. BILLABLE-SOURCES-1 already builds it as `collect` on `declareDocumentGeneration`.
- Relationships and permissions are cross-cutting, not capabilities. Every capability reads its source through a
  declared link and acts as a published operation.
- Party communication (C9) is the only capability with no owner, in flight or chartered. WORKFLOW-ACTIONS-1's
  charter excludes messaging.
- The five new packets, in order: P1 APPROVAL-COMPOSES-1, P2 BUILTIN-LINKS-1, P3 RATED-SOURCES-1, P4 PARTY-MESSAGES-1,
  P5 STOCK-DIMENSIONS-1. Each widens an existing kind. Only P4 adds one action to the C6 rule.
- STOP list: closed-enum sources and triggers, single-purpose totals and triggers, JSON-only members, AI-only
  authoring, and "coming soon" refusals that block combination.

## Evidence read
- `packages/customization/src/{patch,targets,ai-draft-kinds,derived-value,document-generation,billing-binding,line-stock,booking-slot,reservation-source,workflow-draft,structure}.ts`
  and `apply/*.ts` headers.
- The five discovery tests and the audits `docs/execution/audits/*-GAPS.md`. Where an audit and its test disagree,
  the test's assertion was used.
- Plan §5.13 and §5.9.1. `docs/execution/current-plan.md` (top). `program-reviews/2026-12-16-reuse-and-delivery.md`.
- The 14 in-flight branches and their lane briefs, read on 2026-12-18. Five have no branch and are scored by their
  charter only.

## Gates
- Prettier on the note and this record: clean. No code, tests, controls or regenerations (design only, per the brief).

## Not verified
- In-flight unlocks assume each packet meets its charter. Five of them (UNIVERSAL-CALCULATIONS-1, SANDBOXED-LOGIC-1,
  WORKFLOW-ACTIONS-1, RESOURCE-ALLOCATION-1, POSTING-RULES-1) had no branch when read.
- Three branches moved during the read, so their heads may be newer than those cited.
- The requirement scores come from the discovery tests' asserted outcomes. They were not re-run here.

## Test it yourself
1. Open `docs/design-notes/SMALLEST-CAPABILITY-SET.md` and check the §3 table. It shows 40 rows across five
   industries. Each row says today Yes, JSON or No, cites a step ID and names the capability that unlocks it.
2. Pick any "No" row, for example L63 (consolidated freight invoice). Find its step in
   `test/unit/logistics-discovery.test.ts` and confirm that the asserted refusal matches the note.
3. Check that §2 lists all 66 kinds: 31 under the foundation and 35 across C1-C8.

## Decisions
- Nine capabilities, not ten. Billing is folded into document from source, and relationships are treated as
  cross-cutting.
- Communication is added as C9 because three of the five industries are blocked on it.
- The record uses `Status: BUILT` as the brief requires, although the packet is design only.

## Review

Design note only; not reviewed.
