# BATCH-249F — the final join of batch 249: refused Tasks (249E) with the review's fixes, and the fewer-statements journal (249D)

Status: STOP (page-budget "task: confirm" transactions 25/21, BATCH-249D's STOP: it needs an orchestrator ruling or about a day of Critical work; everything else is built and green)
CI tier: pending full
Critical: stock and money Tasks; `0214_task_journal.sql` edited in place (batch-only, not on main; provisional number). Branch `packet/BATCH-249F` from `origin/claude/batch-249` `d6ab00f76`, plus `packet/BATCH-249E` `4c0399520` and `packet/BATCH-249D` `e90521d70` (both heads).

## Today, missing, slice (≤20 lines)
- **Exists.** 249E records a step its own door refused (`task_journal_refused`, `0214`), and the record page stops blocking on it. 249D writes one journal statement per Task boundary (`task_journal_write`).
- **Missing (review of 4e17ca6fd).** R1: a second attempt at a step whose first attempt might still commit could be recorded refused, for example after a stock lock timeout. Then the stock could be posted twice. R2: the schema snapshot was stale. R3: no proof that a server that stays alive keeps the journal unknown.
- **Slice.** The database records a refusal only when no earlier attempt of the step may still commit. "Busy", "timed out" and "lost" are never a refusal. The restart's dismissal is refused-only, decided in the database. Then join 249D by meaning (J1-J6) and regenerate the snapshot once.

## R1-R3, question 2, J1-J6
- **R1 fixed.** `task_journal_step`: if the step's row already existed and the journal is not recorded refused at that step, it stores `step_attempt = NULL`, so `task_journal_refused` answers false. A fresh step, and a Finish after a recorded refusal (ruling 5), still record their attempt. Limit: a second attempt at a step whose first outcome is unknown stays unknown, even when its door truly refused.
- **R1, app half.** `typedRefusal` is an allow-list by meaning (`task-refusal-certainty.ts`). These are never a refusal, at any depth of `cause`:
  - SQLSTATE 08 (connection), 40 (serialization or deadlock), 53 (resources), 55P03 (lock timeout), 57 (cancel or shutdown), 58 and XX (system).
  - `INVENTORY_POSTING_LOCK_TIMEOUT`, `INVENTORY_POSTING_STORAGE_REJECTED` (wraps any raw SQLSTATE), `INVENTORY_POSTING_IDEMPOTENCY_CONFLICT` (something already committed under the key), `MODULE_PROVIDER_FAILURE` (an unmapped raw provider error), `MODULE_WRITE_RETRYABLE`, `MODULE_HEADER_LINES_BUSY`, and any `*_TIMEOUT`, `*_BUSY` or `*_RETRYABLE` code.
  - Certain: a refusal class's business or policy "no", decided from committed facts (a rule, a balance, a state, a fence, a policy, a stale confirmation, a malformed request).
- **R2 fixed.** `db/schema.snapshot.json` regenerated once on the joined tree (249E + 249D + this). It came from a C.UTF-8 cluster (`scripts/dev/fake-docker.sh` with `--locale=C.UTF-8`). `check:schema` passes on the unchanged base `d6ab00f76` and on the joined tree (214 applied, 214 verified).
- **R3 fixed.** New subtests: (b) the R1 sequence on two servers; (a) a cancelled statement while held, with the server alive; and the database half. The control list is below.
- **Question 2.** `task_journal_dismiss(…, refused_only)`: the restart passes true, so the database dismisses only a journal it holds refused when it locks it. The dismissal happens on starting (pressing the action), not at Confirm. The refused step's earlier draft stays.
- **J1.** `task_journal_write(…, attempt uuid)` passes the attempt to the five-argument `task_journal_step` (signature, grant and TypeScript). **J2.** Every write that carries a next run sets and sends a new attempt, the opening's run 0 included. **J3.** `journalStatus` maps `refused_reason`; a missing or non-text value is null. The page tests `!= null` (`test/unit/task-journal-refused-missing.test.ts`). **J4.** `refused` stays its own call on the failure path. **J5.** The pending "done" is written before `refused` (`surface-composition.ts`, catch block). **J6.** Both re-anchored controls were written against the joined text; the snapshot is in R2.
- **Join, test only.** In 249D a boundary is one autocommit statement. A statement held on a lock commits after its process is killed, because PostgreSQL does not see the dead client while it waits. tasks-refused's kill helpers now end that backend too, as 249D's tasks-survive helpers do. No assertion was weakened.

## Proofs (sandbox PostgreSQL 16, Node 22.23.5; Chromium 1243 under the pinned 1228 path)
- `tasks-refused` 9/9 (8 subtests + parent). New: R1 two servers ("Finish on B after 15241 ms", unknown, blocked, stock -1 once); R3 cancel (server alive, unknown, blocked, stock unchanged); the database half. Ruling 3 now also checks that another reader does not see the sentence.
- `tasks-survive-today` 15/15, `tasks-survive-staff` 8/8 (its refused Finish still reads refused after R1), `counter-sale` 1/1, `confirmation-grant-survive` 7/7, `-stock` 6/6, `-rows` 6/6, `staff-receipt-payable` 1/1, `posting-rule-step` 3/3, `booking-slot-ui-tasks` 4/4, `order-pages` 1/1, `speed-fixes` 1/1, `billing-binding-button` 5/5, `customization-validation-record-button` 2/2, `booking-slot-ui` 3/3, `-states` 6/6, `locations` 1/1, `bank-reconciliation` 30/30, `fixed-assets-product` 19/19, `ledger-intercompany-gateway` 10/10 (every PostgreSQL file that drives a Task). Runtime code as at `f155d1059`; later commits changed tests, records and the snapshot only.
- **`page-budget` RED, also red on the base.** Head: `task: confirm: transactions 25 exceeds 21` only (statements 302/302). 249D's head `3fce0562c` alone: the same 25/21. Base `d6ab00f76`: six breaches (sales order detail statements 58/56; open 49/46 and repeats 2/0; review 47/46; confirm transactions 29/21 and statements 362/302). `page-budgets.ts` untouched. The refusal path adds statements only on a refusal.
- Browser (`--workers=1`): operations 12/12, with `payables.spec.ts` and `receivables.spec.ts` unchanged and green; rules 7/7; inventory 12/12; customization 3/3; customization-fields 2/2; customization-orders 3/3; composed 28/28. Each exits 1 only because the suite's unfiltered-run reporter rejects the added `--workers` argument.
- Unit: `task-refusal-certainty` 5/5, `task-journal-refused-missing` 2/2, `task-dismiss-edit` and `customer-credit-refund` (28 in all). Architecture: `surface-runtime-seam` 8/8. `repository-hygiene` 12/13: test 9, a lock-wait deadline, fails the same on the unchanged base `d6ab00f76` (12/13). `dependency-boundaries` needs Docker for its harness tests and was not run here.
- Typecheck green; `eslint .` and `prettier --check .` clean. `regen-shared --check` current; `pack-postgres-shards --check` ran; `expected-red validate` OK (4682 entries, 419 manifests); `git diff --check origin/main HEAD` clean.

## Controls (each reproduced red and restored with `expected-red.mjs run`)
- 249F: `b249f-second-attempt-stores-none` (2 killed: R1 two-server case and the database half), `b249f-busy-is-never-a-refusal` (3 unit tests killed), `b249f-restart-dismisses-refused-only` (database half killed).
- 249E (file and anchor changed): all five red. `b249e-restart-dismisses-own-refused` was re-anchored to `!= null`. `b249e-no-refusal-over-a-later-attempt` now declares the new subtest too (2 killed).
- Re-anchored at the join: `tasks-survive-step-input-written-first` and `batch-249d-one-journal-statement-per-boundary` (2 killed), both red.
- TASKS-SURVIVE-3 staff (file changed): all seven red. TASKS-SURVIVE-1's other four were not re-run on the joined head; 249D ran them red on its head.

## Test it yourself (10 min)
1. Sandbox PostgreSQL (brief's setup), then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/tasks-refused.test.ts` (about 4 minutes, 9 pass). Read the diagnostic "Finish on B after ~15200 ms": that is the stock lock timeout behind a live attempt. The journal stays unknown and blocks, and stock moves once.
2. By hand: overpay a posted invoice of 25 by paying 30. It is refused; the box offers Dismiss at once; Record payment starts again. Then, as another person, open the invoice: the box says the Task was refused, and that its reason is shown to the person who started it.

## Lower findings
- Question 3: fixed. The sentence goes to the starter only; others read "Its reason is shown to the person who started it." (database).
- L1 left: a refused journal past step 1 is not swept. Expiring it is a ruling on time (STOP list). It is bounded by the 50-journal limit per person, and its starter or an editor can dismiss it.
- L2 left: each refused restart of a payment Task leaves its draft payment ("Done, and staying done"). Cleaning it up would undo a committed step.
- L3 left: the stock-document door attests in its own transaction before posting, so "nothing of that step committed" means nothing of its stock or money.
- L4 fixed by R1: a lock timeout is never "was refused".

## Decisions (one line each)
- R3(a) uses a cancelled statement (57014). A terminated backend crashes the ERP process: an unhandled pg client `error` event that existed before this batch (filed). A dead process stays unknown, like SIGKILL.
- When the ERP process is killed, its held boundary statement is ended in the tests. That matches 249D's helpers, so the cut lands before the journal records it.

## Not verified
- No CI run: no workflow was dispatched. Node 22.23.5 ran, not the 22.22.2 pin; no digest test was touched.
- Two servers at once is proven only for the stock lock timeout. Booking refusals stay unknown, as before. The generic refusal page still prints "could not be verified" under a refusal (249E follow-up).
- `dependency-boundaries` (its harness tests need Docker) and TASKS-SURVIVE-1's four unchanged-anchor controls were not run here.
- Filed, one line: a terminated PostgreSQL backend crashes the ERP process (an unhandled `error` event on a checked-out pg client). It existed before this batch and announces itself.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BATCH-249F","base":"d6ab00f76b3c6a01e504001edc8c61298f0a6361","head":"227ea90c534871eb2e9f47ae6df6172a65ef60be","changedPaths":["apps/web/src/surface-composition.ts","apps/web/src/surface-runtime.ts","apps/web/src/task-refusal-certainty.ts","db/migrations/0214_task_journal.sql","db/schema.snapshot.json","docs/execution/packets/BATCH-249D.md","docs/execution/packets/BATCH-249E.md","docs/execution/packets/BATCH-249F.md","package.json","packages/postgres-provider/src/current-policy.ts","packages/postgres-provider/src/request-context.ts","packages/postgres-provider/src/task-journal.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BATCH-249B.expected-red.json","test/evidence/BATCH-249D.expected-red.json","test/evidence/BATCH-249E.expected-red.json","test/evidence/BATCH-249F.expected-red.json","test/evidence/TASKS-SURVIVE-1.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/tasks-refused.test.ts","test/postgres/tasks-survive-staff.test.ts","test/postgres/tasks-survive-today.test.ts","test/unit/customer-credit-refund.test.ts","test/unit/task-journal-refused-missing.test.ts","test/unit/task-refusal-certainty.test.ts"],"symbols":[{"path":"apps/web/src/task-refusal-certainty.ts","name":"uncertainFailure"},{"path":"apps/web/src/surface-composition.ts","name":"typedRefusal"},{"path":"apps/web/src/surface-composition.ts","name":"renderTaskJournals"},{"path":"packages/postgres-provider/src/task-journal.ts","name":"journalStatus"},{"path":"packages/postgres-provider/src/task-journal.ts","name":"TaskJournalBoundary"}]}
```
