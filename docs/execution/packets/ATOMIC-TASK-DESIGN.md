# ATOMIC-TASK-DESIGN — a Task whose steps commit together or not at all, designed

Status: AMENDED (design read folded)

Design only: no product code, no migration, docs only; no Critical pathspec touched (S1 will touch the kernel). No PR.
Base `origin/main` `c42d0f10` (#272; migration top 0140; surface reader top 106). Branch `packet/ATOMIC-TASK-DESIGN`.
Design note: [`docs/design-notes/ATOMIC-TASK.md`](../../design-notes/ATOMIC-TASK.md). Narrative-only: no record-claim block.
Owner decision 2026-12-11: a generic composition-runtime block, declarable in a module definition and offered in
Customize; it must unblock PARTS-FROM-STOCK-S2 (STOP (d), finding 4) and INV-BINS-1 (fix-lane STOP, finding 5).

## Summary

A Task may declare `commit: 'together'`. A provider-side coordinator runs every step on one connection in one
transaction, taking all locks in the kernel's canonical order first, and commits once; any refusal rolls back
everything. The posting kernel gains an enlisted entry that asserts the stock locks are already held and never commits.

## Claims (of the design)

1. Today the kernel cannot run inside an outer transaction: no client parameter (second connection), stock locks must
   precede any savepoint, lock order would invert under a held host row lock (note §2).
2. The minimal safe kernel change is `postEnlisted`: no transaction control, stock locks asserted held (enlistment and
   `pg_locks`), identity asserted, write-set baseline per step; every verifier unchanged; ADR-0026 amended (note §4.3).
3. (Restated by the fold, read item 4.) Every step is authorized inside the Task's transaction, on its connection, before
   any write is visible, records created inside the Task included; checks before `BEGIN` are predictions only (note §6).
4. A retried Task replays and never double-takes: step receipts commit only with the Task receipt (note §7).
5. No stock lock is taken after the first row lock; a detected deadlock rolls back all and retries once (note §8).
6. A refusal says what was not done, why, and that nothing was changed (note §9). The agent sees one plannable Task with
   one confirmation (note §10).

## Design read folded (2026-12-11)

Read `docs/execution/reviews/ATOMIC-TASK-DESIGN-read.md` (BUILD-WITH-CHANGES, option A). Items 1-12 and owner answers
A-C are folded into the note (§15 maps each item to its section); ADR-0026 gains "Amendment 2026-12-11 (ATOMIC-TASK)".
The main change: steps join one held Task transaction through the record writer's joining helpers (note §4.2) instead
of a hand-written enlisted entry per executor; S1 now includes the web runner and agent tools.

## Decisions

- Option A (one outer transaction, kernel enlisted) over B (kernel post-and-move: one-off, widens the writer
  inventory) and C (saga: visible half state, refusable compensations, none exist). C's shape is reserved and refused.
- No per-step savepoints: a Task never continues past a refusal, and a rollback to a savepoint releases later locks.
- The issue grant is attested inside the Task after the drafted image matches the reviewed take set (note §4.4).
- `commit: 'together'` raises the surface reader floor (provisional 107); at most one platform table (`task_runs`).
- INV-BINS-1 ruling (a)-(c) is superseded once S2 lands: no draft can remain.

## Slices

S1 runtime + PARTS-FROM-STOCK-S2 adoption (Critical) · S2 INV-BINS-1 adoption · S3 Customize `addTask` ("Do these
together") with drafter. S1 and S2 both enter the kernel: one after the other. Acceptance tests and twelve expected-red
controls, named by harm, are in note §12.

## Open questions for the owner

Q1 Customize Tasks "do together" by default? (recommend yes) · Q2 other stock postings for the same items wait up to
15 s while a Task runs (recommend accept) · Q3 an owner-declared "undo step" for steps that can never run together,
later (recommend not now). Orchestrator: accept the ADR-0026 amendment with S1.

## Gates

Docs only. `scripts/check-records.sh` and prettier not run in this cloud session (no `node_modules`); CI runs them.

## Test it yourself

Read note §0 and §9: the person confirms once, and every refusal sentence ends with "nothing was changed". Check §1's
four PARTS facts and INV-BINS' three-drafts example each become "nothing saved" under §12's acceptance tests.
