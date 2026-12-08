# LINKED-STEP-DESIGN — a confirmed move on one form also does a step on the form it links to

Status: DESIGNED
CI tier: quick https://github.com/rainerp-com/2rain-greenfield/actions/runs/47988352957

Design only; no product code, no migration. Base `origin/main` `4ad2a12ee` (migration top 0129). Branch `packet/LINKED-STEP-DESIGN`, no PR.
Design: [`docs/design-notes/LINKED-STEP.md`](../../design-notes/LINKED-STEP.md). Trigger: owner request 2026-12-07 (rental order shows Out because the linked delivery work order was completed).
Binding owner rulings: generic Customize block (never rental wiring); a person confirms every hand-over and return (`humanRequired`); each business decides its own rules.

## Claims (all verified in code, cited in the note §1)
1. A workflow cannot do Hand over/Return today: the workflow gateway runs only `o0`, `confirmation:'none'`, create-effect operations (`workflow-gateway.ts:304-308`) and passes a null grant (`:365`); the booking executor demands a grant for WORKFLOW (`booking-capability-executor.ts:257-273`).
2. Every Customize transition is already `humanRequired` (`apply/lifecycle.ts:185,489`); the reviewed-grant door (`semantic-operation-gateway.ts:676-682`, `:727-762`) binds a person's confirmation to the exact input digest.
3. A one-shot grant bound to request key, operation and input exists in SQL for booking (`0053:8-32`, `0059:921-935`).

## Design (summary)
- **Block:** `addLinkedStep` / `removeLinkedStep`. Fields: when (record type + move), the single link, the linkable operation, time recorded (confirmation moment or a date field), note, and what to do on an empty link (S1: Stop). Preview sentence in note §2.
- **Qualifying links:** single stored relation, target operation flagged linkable and `humanRequired`, company-scoped on both sides with the company-carrying key, depth 1, never an ID from input; B resolved from A's stored link in A's company inside the transaction.
- **Grant:** the move's page previews and issues a *reviewed* grant whose input includes the resolved step (exact B, booking, revisions, time, reason). In A's transaction a new definer re-derives everything from stored rows and the release and mints a one-shot `source='linkedStep'` grant keyed `uuid_v5(A request key, step id)`, then calls `booking_apply` on the same connection. Replay returns the prior receipt (unique run key plus booking receipt).
- **Atomic:** any refusal of Y rolls A back (state, audit, occurrence). Failure table in note §5. Run-later mode is an owner-chosen later option, not the default.
- **effectiveAt/back-dating** pass through unchanged; the engine's bound decides (§6). Audit on both records, joined by `linked_step_runs` (§7).
- **Composition:** booking (second door to the same operation), workflows (cannot start or forge), stock slips (independent; guards run first), billing from possession (same actuals leg) (§8).
- **Changes:** canonical-model add-only member, compiler admission, customization patch and preview, gateway reviewed-grant set, interpreter move branch, executor command export, web page lines; **migration yes** (provisional 0130: `linked_step_runs`, grants `source`/`parent_request_key`, definer). Critical (grant SQL, `db/migrations/**`).

## Slices
S1 delivery work order Complete -> Hand over on the linked rental order's booking. S2 Return (with returned quantity). S3 owner-chosen: move-anyway on empty link, several steps, run-later, other capabilities.

## Gates owed to the BUILD
New PostgreSQL shard `linked-step` (estimate 220 s, shard budget check first); unit tests per note §12; T1-T14. Controls (`test/evidence/LINKED-STEP-S1.expected-red.json`, 10): grant-bound-to-input, one-shot, company-match, atomic, no-double-run, no-forged-channel, time-passthrough, reviewed-binding, found-by-link, audit-both.

## Test it yourself
Docs only: read the note §0, §2 (what the owner declares), §4 (what the person sees) and §13 (ten questions with recommended answers).

## Decisions (one line each; the owner confirms the open ones)
- D1 In-transaction, all-or-nothing, not a workflow and not a queue: a person's confirmation on A is bound to Y's exact input (note §3, §9).
- D2 Empty link stops the move in S1; B already out stops the move; both owner-revisitable (Q2, Q3).
- D3 Both permissions required: the move's and Hand over on the linked type (Q7).
- D4 Assistant/API doors cannot confirm a move with a step; they hand over the page link (Q10).
- D5 Open owner questions Q1-Q10 are in note §13 with recommendations; none blocks S1 except Q2, Q3, Q7 (defaults above stand if unanswered).
