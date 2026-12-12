# ATOMIC-TASK-S1 — a Task whose steps commit together or not at all; Parts used takes the parts and moves the order as one

Status: BUILT (gates green locally; full CI rides a train)
CI tier: full (pending)
Critical: `inventory-posting-service.ts` (enlisted mode), `stock-serializer.ts` (held-Task assert), the trust service by content.
No migration, no new table (the Task receipt is a semantic receipt). Surface reader rung `ATOMIC_TASK_SURFACE_READER`,
provisional (next free on the base, renumbered at merge). Branch from `origin/main` `c35d21aa`, merges
`origin/packet/PARTS-FROM-STOCK-S2` `b51d95ba` (never rebased). Design: `docs/design-notes/ATOMIC-TASK.md` (folded, §15),
ADR-0026 amendment 2026-12-11. **Resolves PARTS-FROM-STOCK-S2's STOP (d)** (finding 4: take and move in one transaction).

## Claims

1. A `together` Task (`commit: 'together'`, declarable on any record surface Task) runs every step on one connection in one
   transaction and commits once (`runTaskTogether`); any refusal, crash or deadlock leaves nothing (acceptance (b), (e), (j)).
2. Each step runs through the gateway's ordinary `invoke`, joined to the held transaction (record-writer helpers): its own
   admission and permission decision, on the Task's connection, before anything is visible (read item 4; (b-permission)).
3. The kernel, enlisted, never commits, resets or releases; its stock locks are asserted against the Task's held set and
   `pg_locks` (never taken late); step replays refuse; per-step write-set baseline; no other step may write a stock fact.
4. Retry with the same key replays and never takes twice; after a refusal it runs fresh and succeeds (read item 1; (c), (d)).
5. The receipt is read before any pre-check, so a committed Task is answered "already done" (read item 6; (o)).
6. PARTS: a take on the move is one Task per move: take → confirm the slip → move. Plans `take`/`adopt`/`nothing` never
   block a move (read item 2; (g)); Take and confirm alone are refused on such a record (owner answer A; (h)).
7. Two Tasks on the same stock serialize on the stock locks: one commits, the other is refused whole ((i)).
8. The web runner calls `invokeTask` once (review → one confirm → one sentence; Retry keeps the key); the agent plans,
   executes and verifies a Task as one step (`erp_plan` `{"task": ...}`, `erp_execute`, `erp_verify`); the business map lists it.

## Decisions

- Steps join one held transaction through the existing record-writer helpers instead of a copied "enlisted entry" per
  executor (note §4.2); the two executors that opened their own transaction switch to the joining helpers.
- The issue grant is minted fresh per attempt (inert orphan, refused after 15 min); slip and line ids derive from the step key.
- The take's step input carries only the record; the issue step's input is derived inside the Task and compared with the
  reviewed take set (§4.4). A plan of `nothing` skips the take and the issue (generic: a step reading a skipped step is skipped).
- Fact relations are read from the catalog (the movement, reservation and balance triggers), so a Task with no kernel step is checked.
- PARTS-FROM-STOCK-S2's own suite keeps proving the guard (backstop) with Take and confirm on their own through a test seam
  (`lineStockTaskHooks.standaloneOnMove`), as a record from before this change has them; product code never sets it.
- The wait limit is the kernel's 15 s (owner answer C); its settings page is filed with S3.

## Controls

`test/evidence/ATOMIC-TASK-S1.expected-red.json`: 14 entries, each run red for its declared kills and restored on `f40ddd2`
(`expected-red.mjs run`): take-commits-alone (12), late-stock-lock (m,n), step-receipt-replays (l), step-permission-skipped
(b-permission), baseline-at-begin (11), locks-lost-to-savepoint (12), reader-ignores-together (unit floor), slip-ids-not-from-key
(a), nothing-to-take-blocks (g, l), waiting-slip-blocks (g-adopt), take-alone-on-move-record (h), receipt-after-precheck (o),
foreign-fact-write (p), deadlock-not-retried (e). Re-pointed (drifted by this packet), run red and restored too:
PARTS-FROM-STOCK-1 `lsk-f1-probe-inside-transaction`, WRITE-FENCE-1 `wf1-g1-posting-stock-before-staff-session`.

## Gates

On `f40ddd2`: typecheck, eslint and prettier (changed files) green; `check:language-coverage` green (decision
`ATOMIC-TASK-S1.json`); `regen-shared --check` current; test:unit **1640/1640** (after `git fetch --unshallow`; a shallow
clone reds about 20 git-history tests). PostgreSQL (sandbox recipe): `atomic-task` 18/18 (115 s, shard postgres-57, estimate
170 s, shard sum 470 s), `line-stock-move` 10/10 (111 s), `line-stock` 13/13 (140 s). Schema snapshots regenerated under C
collation: identical (no migration). Pool sizes: runtime 6, issuer 2 (distinct logins). Hold time: not timed separately; a whole acceptance case (review + Task) ran
in 0.25–0.36 s; worst-case wait 2 × 15 s with the one retry. Machine line for the CI-tier checker:
CI tier: pending full

## Test it yourself

1. `corepack pnpm dev:reset`, then `corepack pnpm dev`. Build the Repair order of PARTS-FROM-STOCK-1 step 1. Draft its
   "Lines take stock" with `"take":{"when":"move","moves":["northstar.app:operation.custom_repair_order_action_parts_used"]}`.
   Approve and activate it.
2. Make a Repair order with 2 of a stocked item. Its page shows **Parts used** as a Task, and shows no "Take parts from
   stock" button. Press it. The review says "Takes one line from stock (2) and moves the record, together". Confirm: the
   van shows 2 fewer, and the order is at Parts used.
3. Make another order. Press Parts used and stop at the review. In another tab, change the order's name. Confirm: one
   sentence, "Parts used was not done: the record changed since you opened it; … Nothing was changed." The van is unchanged
   and no slip exists.
4. An order with labour only: Parts used moves it, and no slip is made.
5. Automated: `test/postgres/atomic-task.test.ts` (18 cases) and `test/unit/atomic-task.test.ts`.

## Filed

- S2 (put-away), S3 (Customize "Do these together", settings page for the wait) as chartered in note §12.
- No test drives a step that returns an `unsupported` envelope inside a Task (the coordinator throws on it; read item 5); a
  control for it needs a retired-operation fixture.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "ATOMIC-TASK-S1", "base": "c35d21aa770517900b2df2bbba8229f89b3796ea", "head": "f40ddd23c4898380950e8643d921232a8411f2a4", "changedPaths": ["apps/web/src/gateway-error-codes.ts", "apps/web/src/message-catalog.ts", "apps/web/src/surface-composition.ts", "apps/web/src/surface-runtime.ts", "apps/web/test/browser/message-catalog.spec.ts", "apps/web/test/surface-runtime-contract.test.ts", "docs/architecture/posting-kernel-guarantees.md", "docs/execution/packets/PARTS-FROM-STOCK-S2.md", "docs/execution/reviews/PARTS-FROM-STOCK-S2-review.md", "package.json", "packages/canonical-model/src/atomic-task.ts", "packages/canonical-model/src/line-stock.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/schemas.ts", "packages/canonical-model/src/surface-composition.ts", "packages/compiler/src/projections.ts", "packages/customization/src/apply/approval.ts", "packages/customization/src/apply/line-stock.ts", "packages/customization/src/render.ts", "packages/operations-agent/src/session.ts", "packages/operations-agent/src/tools.ts", "packages/postgres-provider/src/atomic-task-errors.ts", "packages/postgres-provider/src/atomic-task.ts", "packages/postgres-provider/src/document-stock-executor.ts", "packages/postgres-provider/src/inventory-posting-capability-executor.ts", "packages/postgres-provider/src/inventory-posting-service.ts", "packages/postgres-provider/src/line-stock-draft.ts", "packages/postgres-provider/src/line-stock-guard.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/record-writer-transaction.ts", "packages/postgres-provider/src/request-context.ts", "packages/postgres-provider/src/serving-gateways.ts", "packages/postgres-provider/src/stock-serializer.ts", "packages/postgres-provider/src/trust/postgres-trust-service.ts", "packages/runtime/src/atomic-task-contract.ts", "packages/runtime/src/semantic-operation-gateway.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/ATOMIC-TASK-S1.expected-red.json", "test/evidence/PARTS-FROM-STOCK-1.expected-red.json", "test/evidence/PARTS-FROM-STOCK-S2.expected-red.json", "test/evidence/WRITE-FENCE-1.expected-red.json", "test/fixtures/g2/language-conformance/decisions/ATOMIC-TASK-S1.json", "test/helpers/line-stock-world.ts", "test/helpers/reachability-producers.ts", "test/postgres/atomic-task.test.ts", "test/postgres/line-stock-move.test.ts", "test/unit/atomic-task.test.ts", "test/unit/line-stock-customize.test.ts", "test/unit/line-stock-move.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/atomic-task.ts", "name": "runTaskTogether"}, {"path": "packages/postgres-provider/src/stock-serializer.ts", "name": "acquireTaskStockLocks"}, {"path": "packages/postgres-provider/src/stock-serializer.ts", "name": "assertStockIdentityLocksHeld"}, {"path": "packages/canonical-model/src/atomic-task.ts", "name": "togetherTaskProblem"}, {"path": "packages/canonical-model/src/atomic-task.ts", "name": "ATOMIC_TASK_SURFACE_READER"}, {"path": "packages/postgres-provider/src/record-writer-transaction.ts", "name": "runHeldTask"}, {"path": "packages/postgres-provider/src/record-writer-transaction.ts", "name": "heldTask"}, {"path": "packages/runtime/src/atomic-task-contract.ts", "name": "TaskRefusedError"}, {"path": "apps/web/src/surface-composition.ts", "name": "togetherRefusalSentence"}, {"path": "packages/postgres-provider/src/line-stock-draft.ts", "name": "takeOnMoveSentence"}, {"path": "packages/postgres-provider/src/atomic-task-errors.ts", "name": "TaskStepAlreadyCommittedError"}]}
```
