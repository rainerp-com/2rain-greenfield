# AI-EMPLOYEE-DESIGN · The assistant as a governed AI employee: runs, routines, guardrails, learning, large data, files

Status: AMENDED
Design only, no product code, no migration · tier: none (docs) · Critical paths touched: none · stops: none in this packet.
Base `origin/main` `506750fd`. Design note `docs/design-notes/AI-EMPLOYEE.md`. Proposed ADR
`docs/decisions/ADR-XXXX-ai-employee-principal-and-governed-autonomy.md` (status Proposed; partly supersedes ADR-0009;
names the amended plan lines and ADR-0073/0081/0088/0091). Design read
`docs/execution/reviews/AI-EMPLOYEE-design-read.md`: BUILD WITH AMENDMENTS. **Amended twice on 2026-12-10:** first the
review's amendments 1-16, then the owner direction "dont place strict rules, make the ai as capable as possible then after i can
figure it out later", which overrides the review where they conflict (note §0 table: Review said / Owner direction / Design now). Side track: no slice starts before the
rental walkthrough. Everything is demo-only until sign-in.

## Summary
Governing principle: **maximum capability; every limit is an owner setting** (switch on, off, raise or remove; plain-words risk warning
each; the review's advice kept as a documented Recommended preset). The AI gains an identity (own `ai_employee_accounts` table, `AGENT`
principal, any role the owner assigns up to owner-equivalent), durable multi-step runs and routines, and can act on everything the app
can do. Default: it acts within its role without asking, except before money-moving and before sending anything outside the company.
Unattended money, AI publishing of Customize changes (any kind, per-kind one-time owner opt-in), AI-created routines, auto-applied
learning, usage capture (default on, staff notice shown automatically) and tainted-run handling (default asks, option trust) are
settings. **Always on, six items:** tenant/company isolation; the AI cannot change its own settings, role or permissions; full audit;
an off switch; writes through the normal gateways (five tools); the AI never signs or consents as the customer.
Correctness amendments kept: live authority per call, step key written before the gateway call, cap consumed in the write transaction
when a cap is set, grantor recorded as approver of record, own table, decision bars keyed on principal kind, release pinning, ADR names
what it amends, ADR-0091 rebase, AI-MEMORY alignment.

## Slices (capability first; sizes, Critical, migrations in note §14)
S1 AI account + acting across all operations (L, Critical) · S2 durable runs (L, Critical) · S3a routines (L, Critical) · S3b calendar
trigger (M) · S4 unattended writes and money (L, Critical) · S5a ADR-0091 large data (L) · S5b files (L, Critical) · S6 settings
screen (M, Critical) · S7 AI publishes Customize, per-kind opt-in (M, Critical) · S8 usage capture + automatic notice (M, Critical) ·
S9 batch card/undo (M) · S10 learning proposals (L) · S11 sign/consent for the business (M, Critical) · S12 file → batches (M).
**Every Critical tier is demo-only until sign-in closes.**

## Test it yourself (after S1-S3a)
Create "Rae (AI)" with the Rental desk role. As Maria, ask it to list overdue rentals and mark them Reminded; it does so without asking.
Close the browser, reopen, and watch it finish with "Rae (asked by Maria)" in the history. Remove Maria's rental permission: her 7am
routine suspends. Kill Rae mid-run: the next write is refused.

## Decisions (one line each)
- D1 AI employee = own table, `AGENT` kind, any role the owner assigns; only a human owner assigns it; bars keyed on kind.
- D2 Authority checked live on every call; routines default to author's grants ∩ AI role, owner may grant the full role.
- D3 Step key = hash(run_id, step_no), written before the call; resume reconciles through release-free receipts.
- D4 Routine = new workflow action kind with its own table; AI proposes by default, may create by setting; digest carry-forward.
- D5 Unattended work and money follow the confirmation setting; setter/grantor is approver of record; cap (optional) consumed in the write transaction.
- D6 Customization: person approves by default; per-kind one-time owner opt-in lets the AI publish any kind; compiled diff classifies, refuses un-opted kinds and self-power changes.
- D7 Large data on ADR-0091 (default read budget, raisable); `outputMode:'workspace'` named as a schema change.
- D8 Usage capture: default on, notice shown automatically, opt-out, retention and group size as settings.
- D9 PO guard via `addValidation` (ruling 4); no `presentWhen`. Memory via AI-MEMORY's queries and operations.

## Open (owner)
Counsel's read of the staff notice wording (S8) · whether this setting satisfies ADR-0088's separate ruling on unattended outward
sending · reconcile AI-MEMORY's "no performance scoring" exclusion · ADR acceptance before S1.
