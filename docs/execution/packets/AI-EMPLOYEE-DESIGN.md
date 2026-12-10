# AI-EMPLOYEE-DESIGN · The assistant as a governed AI employee: runs, routines, guardrails, learning, large data, files

Status: DESIGNED
Design only, no product code, no migration · tier: none (docs) · Critical paths touched: none · stops: none in this packet.
Base `origin/main` `506750fd`. Design note `docs/design-notes/AI-EMPLOYEE.md`. Proposed ADR
`docs/decisions/ADR-XXXX-ai-employee-principal-and-governed-autonomy.md` (status Proposed; partly supersedes ADR-0009;
names the amended plan lines and ADR-0073/0081/0088/0091). Design read
`docs/execution/reviews/AI-EMPLOYEE-design-read.md`: BUILD WITH AMENDMENTS. The orchestrator ruling accepted
amendments 1-16, and they are applied in the note and ADR (marked "A n"). Side track: no slice starts before the
rental walkthrough. Everything is demo-only until sign-in.

## Summary
The AI gains an identity (its own `ai_employee_accounts` table, `AGENT` principal, a role like a person), persistence
(durable run records) and a schedule (routines as a new workflow action kind). It gains no new power: five tools, two
gateways, the same Customize lane. Authority is always live role(AI) ∩ a live human of record ∩ company. Guardrails
are tenant policy: an adjustable tier the owner can tighten or remove, and a fixed floor enforced in SQL and the host
(kill switch, kind-keyed bars, taint flag, cap ledger). Learning produces evidence-backed proposals only. The AI drafts
and a human approves, per change or through a standing class approval over a closed allow-list.

## Claims (verified on main, file:line in note section 1)
- Agent writes are recorded as the human on channel AGENT (`serving-gateways.ts:941-955`). The AGENT kind and
  delegation exist unused (0006).
- Runs, plans and approvals are held in process memory (`assistant-endpoint.ts:2-4`, `:171`; `session.ts:293`).
- Decision bars test workflow-automation membership, not kind (0055:121, 0118:80, 0046:135-138).
- Money needs a human of record (`ledger-capability-executor.ts:326-332`). Customize approval needs a passkey (0055).
- Receipts are release-free (0010:6-13). The workflow worklist is o0-only and journal-bound (0046:120-147).
- No calendar trigger (`schemas.ts:3611`); no usage capture; no PO field. Files: PNG/JPEG/PDF only.
- ADR-0091 is the accepted analysis workspace (4 sources, 20,000 rows, 8 MiB).

## Slices (sizes, Critical, migrations in note section 14)
S1a principal + SQL kill switch (L, Critical) · S2 durable runs (L, Critical) · S3 policy + taint (M, Critical) · S4a
read-only routines (L, Critical) · S4b calendar trigger (M) · S5 unattended writes + cap ledger (L, Critical) · S6
standing class approval + compiled-diff (M, Critical, migration) · S7 usage capture after counsel (M, Critical) · S8
ADR-0091 workspace (L) · S9 batch card (M, migration) · S10 learning proposals (L, migration) · S11 files (L, Critical) ·
S12 file → batches (M, deferred).

## Test it yourself (after S1a-S4a)
Create "Rae (AI)" with the Rental desk role. As Maria, ask it to list overdue rentals and mark them Reminded. Close the
browser, reopen, and watch it finish with "Rae (asked by Maria)" in the history. Remove Maria's rental permission: her
7am routine suspends. Kill Rae mid-run: the next write is refused.

## Decisions (one line each)
- D1 AI employee = own table, `AGENT` kind, never credentials or decision authority; bars keyed on kind.
- D2 Authority = live role(AI) ∩ live human of record ∩ company, on every call; routines suspend when the author loses it.
- D3 Step key = hash(run_id, step_no), written before the call; resume reconciles through release-free receipts.
- D4 Routine = new workflow action kind with its own table; never AI-authored; dependency-digest carry-forward.
- D5 Unattended: template, then grant (≤ 90 d, cap ledger in the write tx, grantor = approving human), then own queue.
- D6 Customization: the AI is the maker, a human is the checker; standing class approval; allow-list arrangeLayout/saveListView/help.
- D7 Large data on ADR-0091; `outputMode:'workspace'` named as a schema change; declared-relation joins only.
- D8 Usage capture is monitoring: off by default, notice, opt-out, min group 5, never for performance.
- D9 PO guard via `addValidation` (ruling 4); no `presentWhen`. Memory via AI-MEMORY's queries and operations.

## Open (owner)
Counsel's read of the S7 notice · choice of the first unattended money class (S5) · ADR acceptance before S6.
