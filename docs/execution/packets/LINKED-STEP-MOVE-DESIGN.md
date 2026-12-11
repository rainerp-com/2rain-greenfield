# LINKED-STEP-MOVE-DESIGN — a linked step that moves the linked record's lifecycle

Status: DESIGNED
CI tier: quick https://github.com/rainerp-com/2rain-greenfield/actions/runs/48457560806
Design only · tier: docs · Critical paths touched: none · stops: none (owner questions MQ1-MQ5 recorded with recommendations).
Base `origin/main` `506750fd6`. Note: `docs/design-notes/LINKED-STEP-MOVE.md`; amendment pointer `docs/design-notes/LINKED-STEP.md` §15.
Owner request 2026-12-07; gap `docs/execution/audits/RENTAL-CUSTOMIZE-GAPS.md` item 6 (branch `packet/WALKTHROUGH-REAUDIT-1`).

## Claims (design)
1. Member: `addLinkedStep` unchanged; `operation` may name a move operation of the linked type → `operationKind: 'move'` (add-only, rung); one Hand over step and one move step per move, same link (note §2, M1-M6).
2. Authority never broader than pressing the move by hand: same reviewed grant on A; gateway-supplied `authorizeLinkedMove` at A's policy epoch; B's own precondition, guards, revision, company predicate, state-writer check and occurrence via the generic writer's own functions (§3).
3. Same transaction as S1, after A's occurrence; any refusal of B's move raises and everything rolls back (S1's mode, ruling Q4) (§4).
4. Order fixed: A's move → Hand over → B's move; the other order cannot succeed (`booking.staleOwnerRevision`) and would upgrade locks (§5).
5. Already moved counts as done only when reviewed so (R1 analog); replay returns A's receipt; retry after refusal as S1 §3.8 (§6).
6. B's move audited as on a manual press: child accepted invocation + change document; sibling join `platform.linked_move_runs` (§7).

## Controls planned (silent harm only)
`linked-move-atomic`, `-permission`, `-epoch`, `-own-rules`, `-reviewed`, `-found-by-link`, `-audit-b`, `-approval-refused` (note §10).

## Slices
MOVE-S1 (closes gap item 6), MOVE-S2 (screen form + drafter), later items owner-chosen (note §9).

## Decisions
- Sibling note rather than a long amendment: LINKED-STEP.md is already 513 lines; §15 there points to it.
- Sibling join table, not a widened `linked_step_runs`: its booking foreign key and outcome check are booking invariants.
- Guards on B's move run at confirm only (they lock FOR UPDATE; the review is read-only); the review says so.

## Gates
- Docs-only: `scripts/check-records.sh`.
