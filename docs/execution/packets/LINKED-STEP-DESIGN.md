# LINKED-STEP-DESIGN — a confirmed move on one form also does a step on the form it links to

Status: AMENDED 2
CI tier: quick https://github.com/rainerp-com/2rain-greenfield/actions/runs/48036715999

Quick run on `4de478673`: install/quality/build and architecture green; red only on the repo-wide gitleaks *remainder* false positive from `packet/UNIT-DOWN-1` history (same red on CI-QUALITY-SPLIT and SIGN-SLOT-CUSTOMIZE-S1; fix in flight on `fix/gitleaks-unit-down-fp`, `.gitleaksignore`); not from this docs-only diff.
Design only; no product code, no migration. First written on `4ad2a121a`; amended 2026-12-08 on `origin/main` `4588d4711` (migration top 0130); amended round 2 the same day on the same main tip (anchors re-located by symbol). Branch `packet/LINKED-STEP-DESIGN`, no PR.
Design: [`docs/design-notes/LINKED-STEP.md`](../../design-notes/LINKED-STEP.md). Reads: [`reviews/LINKED-STEP-design-read.md`](../reviews/LINKED-STEP-design-read.md) (P1-P12, W1-W9) and [`reviews/LINKED-STEP-design-confirm.md`](../reviews/LINKED-STEP-design-confirm.md) (BUILD WITH AMENDMENTS A1-A9); all folded in, note §14.
Trigger: owner request 2026-12-07. Binding: generic Customize block; a person confirms every hand-over and return (`humanRequired`); each business decides its own rules.
Reservations: migration: next free number at integration; shard **postgres-68**; rung numbered at merge.

## Claims (verified on `4588d4711`, cited in note §1)
1. A workflow cannot do Hand over/Return: the workflow gateway runs only `o0`, `confirmation:'none'`, create-effect operations and passes no grant (`workflow-gateway.ts:303-310,365`); the booking executor demands a grant for WORKFLOW (`booking-capability-executor.ts:257-274`).
2. The booking grant is written only by the separate issuer login (`0053:1-3,21`, `E:275-290`) and matched by `booking_apply` on the exact command, key, principal and channel (`0126:94-108`). A move's gateway grant has no `grantId` today (`G:690-696`).
3. `booking_apply` reports a refusal as `{refused}`, not a raise (`0126:242-244`); one code covers three start causes (`0059:435`).

## Design (summary)
- **Block:** `addLinkedStep`/`removeLinkedStep`. S1: move → single link → Hand over; time = confirmation moment (no `effectiveAt`); Stop on empty link; no note.
- **Admission:** single stored link the move cannot write; target `start` on unit/pool `booking.fulfilment/v1` (no class); company-scoped both sides; depth 1; no mutual steps; disjoint ownership trees; no approval-declaring move; one step.
- **Grant (P1):** new `prepareMoveReview` (refuses AGENT) → reviewed grant carrying Y's command, with a `grantId`; the token reaches the serving interpreter, which verifies it and has the existing issuer attest (11-argument form) the step's booking grant (`uuid_v5` of grant id + request key + step); after the module-role scope closes, in A's transaction (UPDATE, occurrence, steps), `runLinkedSteps` re-derives B from A's link and the live booking in Y's role, compares id/revision/expect with the token, calls `booking_apply` with the same bytes. No new grant writer; `linked_step_runs` is an audit join.
- **Atomic (P2):** `{refused}` raises; A rolls back. **Doors (P3):** refusal in `issueConfirmationGrant`; redirects designed for 5 web doors + 3 found (agent, approvals apply, measure harness).
- **Already out (Q3/Q6, narrowed by R1):** only if the review showed it and the live booking keeps the reviewed id and revision → A completes, nothing moved, both records show "already handed over by <who> at <when>" (the `start` row); Hand over permission on B still required (R4); any change → stale; no live booking (incl. `noShow`) or other states stop with distinct sentences from a state read.
- **Witness (P7):** release verification checks the grant door refuses and a fresh A refuses before any attest; never a real hand-over.

## Slices
S1 confirmation moment, unit/pool, no approval-declaring moves. S2 Return (quantity omitted by default). S3 owner-chosen extras (note §11).

## Gates owed to the BUILD
Shard `postgres-68` (220 s, budget check first); unit tests per note §12. Controls (`test/evidence/LINKED-STEP-S1.expected-red.json`, 12): grant-bound-to-input, one-shot, company-match, atomic, reviewed-booking, grant-door, no-time, reviewed-binding, found-by-link, audit-both, permission-on-B, permission-already-out. T1-T19 (T3b, T6b added).

## Test it yourself
Docs only: read note §0, §2 (what the owner declares), §5 (what each case does) and §13 (rulings).

## Decisions (one line each)
- D1 In-transaction, all-or-nothing; the person's reviewed grant carries Y's exact command, attested by the existing issuer (note §3).
- D2 Owner rulings 2026-12-08 recorded in note §13 (Q1-Q10); Q9 deferred until billing is bound to possession.
- D6 Round 2 owner rulings 2026-12-08 recorded in note §13 (R1-R5); R1 narrows Q3+Q6.
- D3 Verification found two more lock cases (A ancestor of B, common ancestor): refused at admission with the read's case (note §2 rule 5).
- D4 Verification found three more ordinary-grant doors; all meet the same chokepoint, redirects in note §10.
- D5 P9: no `cause` added to `booking_record_change`; B's history line is rendered from the join row.

## Amendments
P1 §3, §1, §7, §9, §10 · P2 §3.5, §5, control 4 · P3 §3.7, §10 Doors, control 6 · P4 §2, §6 · P5 §2, §4, §6, control 7 · P6 §2 rules 4-5, §3.4, §5 · P7 §10 Witness, T17 · P8 §5, §10 DB · P9 §7 · P10 §2 rules 2-3, §3.4, T14-T15, controls 3, 11 · P11 §3.1 · P12 §2 rule 6 · W1 header, §10 · W2 §1, §3.8 · W3 §3.4 · W4 §3.1 · W5 §8 · W6 §2, control 9 · W7 §5 · W8 §2 · W9 control 1. Full map: note §14.

## Amendments round 2 (confirm read A1-A9 + rulings R1-R5, 2026-12-08)
A1 note §3 (reviewed booking, 3.1, 3.4, value source), §5 rows 1-3, §7, T3/T3b/T10/T16/T18, control 5 · A2 §3.3, §10 G / Serving wiring / I · A3 §3.4, §5 *Ordering*, §10 I · A4 §3.2, §3.8, T13 · A5 §3.1, §3.4, §4, §5, §10 DB `mayHandOver`, T14, control 12 · A6 §3.1, §10 *Doors*, T12 · A7 §2 rule 5, §5 *Ordering*, T9 · A8 §3.5, §5, §2 preview, §0, T6b · A9 §10 *Witness*, T17.
Rulings: R1 same unit = reviewed booking id + revision, already-out only if reviewed (narrows Q3+Q6) → §3, §5, §8, §13 · R2 no live booking / `noShow` stops A → §3.4, §5, T18 · R3 `start` row; values from the verified token; nothing attested or consumed on already-out → §3, §7, control 5 · R4 Hand over permission on already-out via `booking_require_permission` → §3.4, §10 DB, T14, control 12 · R5 no fixed migration number → header, §10. Full map: note §14 *round 2*.
