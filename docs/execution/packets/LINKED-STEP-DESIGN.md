# LINKED-STEP-DESIGN — a confirmed move on one form also does a step on the form it links to

Status: AMENDED
CI tier: quick https://github.com/rainerp-com/2rain-greenfield/actions/runs/48029725162

Design only; no product code, no migration. First written on `4ad2a121a`; amended 2026-12-08 on `origin/main` `4588d4711` (migration top 0130). Branch `packet/LINKED-STEP-DESIGN`, no PR.
Design: [`docs/design-notes/LINKED-STEP.md`](../../design-notes/LINKED-STEP.md). Read: [`reviews/LINKED-STEP-design-read.md`](../reviews/LINKED-STEP-design-read.md) (BUILD WITH AMENDMENTS; every P1-P12 and W1-W9 folded in, note §14).
Trigger: owner request 2026-12-07. Binding: generic Customize block; a person confirms every hand-over and return (`humanRequired`); each business decides its own rules.
Reservations: migration **0134** (0131-0133 taken), shard **postgres-68**, rung numbered at merge.

## Claims (verified on `4588d4711`, cited in note §1)
1. A workflow cannot do Hand over/Return: the workflow gateway runs only `o0`, `confirmation:'none'`, create-effect operations and passes no grant (`workflow-gateway.ts:303-310,365`); the booking executor demands a grant for WORKFLOW (`booking-capability-executor.ts:257-274`).
2. The booking grant is written only by the separate issuer login (`0053:1-3,21`, `E:275-290`) and matched by `booking_apply` on the exact command, key, principal and channel (`0126:94-108`). A move's gateway grant has no `grantId` today (`G:690-696`).
3. `booking_apply` reports a refusal as `{refused}`, not a raise (`0126:242-244`); one code covers three start causes (`0059:435`).

## Design (summary)
- **Block:** `addLinkedStep`/`removeLinkedStep`. S1: move → single link → Hand over; time = confirmation moment (no `effectiveAt`); Stop on empty link; no note.
- **Admission:** single stored link the move cannot write; target `start` on unit/pool `booking.fulfilment/v1` (no class); company-scoped both sides; depth 1; no mutual steps; disjoint ownership trees; no approval-declaring move; one step.
- **Grant (P1):** new `prepareMoveReview` → reviewed grant carrying Y's command, with a `grantId`; the existing issuer attests the step's booking grant (`uuid_v5` of grant id/request key and step); in A's transaction `runLinkedSteps` re-derives B from A's link, checks company and revision, calls `booking_apply` with the same bytes. No new grant writer; `linked_step_runs` is an audit join.
- **Atomic (P2):** `{refused}` raises; A rolls back. **Doors (P3):** refusal in `issueConfirmationGrant`; redirects designed for 5 web doors + 3 found (agent, approvals apply, measure harness).
- **Already out (Q3/Q6):** same booking, same unit → A completes, nothing moved, both records show "already handed over by <who> at <when>"; other states stop with three distinct sentences from a state read.
- **Witness (P7):** release verification checks the grant door refuses and a fresh A refuses before any attest; never a real hand-over.

## Slices
S1 confirmation moment, unit/pool, no approval-declaring moves. S2 Return (quantity omitted by default). S3 owner-chosen extras (note §11).

## Gates owed to the BUILD
Shard `postgres-68` (220 s, budget check first); unit tests per note §12; T1-T18. Controls (`test/evidence/LINKED-STEP-S1.expected-red.json`, 11): grant-bound-to-input, one-shot, company-match, atomic, no-double-run, grant-door, no-time, reviewed-binding, found-by-link, audit-both, permission-on-B.

## Test it yourself
Docs only: read note §0, §2 (what the owner declares), §5 (what each case does) and §13 (rulings).

## Decisions (one line each)
- D1 In-transaction, all-or-nothing; the person's reviewed grant carries Y's exact command, attested by the existing issuer (note §3).
- D2 Owner rulings 2026-12-08 recorded in note §13 (Q1-Q10); Q9 deferred until billing is bound to possession.
- D3 Verification found two more lock cases (A ancestor of B, common ancestor): refused at admission with the read's case (note §2 rule 5).
- D4 Verification found three more ordinary-grant doors; all meet the same chokepoint, redirects in note §10.
- D5 P9: no `cause` added to `booking_record_change`; B's history line is rendered from the join row.

## Amendments
P1 §3, §1, §7, §9, §10 · P2 §3.5, §5, control 4 · P3 §3.7, §10 Doors, control 6 · P4 §2, §6 · P5 §2, §4, §6, control 7 · P6 §2 rules 4-5, §3.4, §5 · P7 §10 Witness, T17 · P8 §5, §10 DB · P9 §7 · P10 §2 rules 2-3, §3.4, T14-T15, controls 3, 11 · P11 §3.1 · P12 §2 rule 6 · W1 header, §10 · W2 §1, §3.8 · W3 §3.4 · W4 §3.1 · W5 §8 · W6 §2, control 9 · W7 §5 · W8 §2 · W9 control 1. Full map: note §14.
