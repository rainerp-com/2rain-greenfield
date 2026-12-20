# BATCH-249F — the final join of batch 249: refused Tasks (249E) with the review's fixes, and the fewer-statements journal (249D)

Status: STOP (in progress: BATCH-249D not BUILT; page-budget "task: confirm" transactions 25/21 on 249D's head alone)
CI tier: pending full
Critical: stock and money Tasks; `0214_task_journal.sql` edited in place (batch-only, not on main; provisional number). Branch `packet/BATCH-249F` from `origin/claude/batch-249` `d6ab00f76`, plus `packet/BATCH-249E` `4e17ca6fd` and `packet/BATCH-249D` `5d6c525b4`, `3fce0562c`.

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
- **R2.** PENDING: the snapshot, regenerated once on the joined tree from a C.UTF-8 cluster. `check:schema` passes on the unchanged base `d6ab00f76` (214 applied).
- **R3 fixed.** New subtests: (b) the R1 sequence on two servers; (a) a cancelled statement while held, with the server alive; and the database half. The control list is below.
- **Question 2.** `task_journal_dismiss(…, refused_only)`: the restart passes true, so the database dismisses only a journal it holds refused when it locks it. The dismissal happens on starting (pressing the action), not at Confirm. The refused step's earlier draft stays.
- **J1.** `task_journal_write(…, attempt uuid)` passes the attempt to the five-argument `task_journal_step` (signature, grant and TypeScript). **J2.** Every write that carries a next run sets and sends a new attempt, the opening's run 0 included. **J3.** `journalStatus` maps `refused_reason`; a missing or non-text value is null. The page tests `!= null` (`test/unit/task-journal-refused-missing.test.ts`). **J4.** `refused` stays its own call on the failure path. **J5.** The pending "done" is written before `refused` (`surface-composition.ts`, catch block). **J6.** Both re-anchored controls were written against the joined text; the snapshot is in R2.
- **Join, test only.** In 249D a boundary is one autocommit statement. A statement held on a lock commits after its process is killed, because PostgreSQL does not see the dead client while it waits. tasks-refused's kill helpers now end that backend too, as 249D's tasks-survive helpers do. No assertion was weakened.

## Proofs (sandbox PostgreSQL 16, Node 22.23.5)
- PENDING

## Controls (each run red)
- PENDING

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
- PENDING
