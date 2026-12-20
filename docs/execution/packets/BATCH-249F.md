# BATCH-249F — the final join of batch 249: refused Tasks (249E) with the review's fixes, and the fewer-statements journal (249D)

Status: STOP (in progress: waiting for BATCH-249D to be BUILT; R1-R3 fixed and proven)
CI tier: pending full
Critical: stock and money Tasks; `0214_task_journal.sql` edited in place (batch-only, not on main; provisional number). Branch `packet/BATCH-249F` from `origin/claude/batch-249` `d6ab00f76` + `origin/packet/BATCH-249E` `4e17ca6fd`.

## Today, missing, slice (≤20 lines)
- **Exists.** 249E records a step its own door refused (`task_journal_refused`, `0214`), and the page stops blocking on it. 249D writes one journal statement per Task boundary (`task_journal_write`).
- **Missing (review of 4e17ca6fd).** R1: a second attempt at a step whose first attempt might still commit could be recorded refused, for example after a stock lock timeout. Then the stock could be posted twice. R2: the schema snapshot was stale. R3: no proof that a server that stays alive keeps the journal unknown.
- **Slice.** The database records a refusal only when no earlier attempt of the step may still commit. "Busy", "timed out" and "lost" are never a refusal. The restart's dismissal is refused-only, decided in the database. Then join 249D by meaning (J1-J6) and regenerate the snapshot once.
- **Follow-ups (listed, not built).** See "Left, with the reason".

## R1-R3
- **R1 fixed.** `task_journal_step`: when the step's row already existed and the journal is not recorded refused at that step, `step_attempt = NULL`. So `task_journal_refused` answers false and the journal stays unknown. A fresh step, and a Finish after a recorded refusal (ruling 5), still record their attempt. App half: `typedRefusal` is now an allow-list by meaning (`apps/web/src/task-refusal-certainty.ts`). It never counts SQLSTATE 08 (connection), 40 (serialization or deadlock), 53 (resources), 55P03 (lock timeout), 57 (cancel or shutdown), 58 or XX (system), at any depth of `cause`. It also never counts the codes that wrap these: `INVENTORY_POSTING_LOCK_TIMEOUT`, `INVENTORY_POSTING_STORAGE_REJECTED` (any raw SQLSTATE), `INVENTORY_POSTING_IDEMPOTENCY_CONFLICT` (something already committed under the key), `MODULE_PROVIDER_FAILURE` (an unmapped raw provider error), `MODULE_WRITE_RETRYABLE`, `MODULE_HEADER_LINES_BUSY`, and any `*_TIMEOUT`, `*_BUSY` or `*_RETRYABLE` code. What stays certain is a refusal class's business or policy "no", decided from committed facts: a rule, a balance, a state, a fence, a policy, a stale confirmation or a malformed request.
- **R2.** The snapshot is regenerated once, on the joined tree, from a C.UTF-8 cluster. `check:schema` passes on the unchanged base `d6ab00f76` (214 applied, PASS).
- **R3 fixed.** New subtests in `tasks-refused.test.ts`: (b) the R1 sequence with two servers; (a) the step's statement cancelled while held, with the server alive; and the database half (second attempt, refused-only). One control for each half.

## Proofs (sandbox PostgreSQL 16, Node 22.23.5)
- PENDING

## Controls `test/evidence/BATCH-249F.expected-red.json`
- PENDING

## Test it yourself (10 min)
1. Sandbox PostgreSQL (brief's setup), then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/tasks-refused.test.ts` (about 6 minutes). Read the diagnostic "Finish on B after ~15000 ms": that is the stock lock timeout behind a live attempt. The journal stays unknown and blocks, and stock moves once.
2. By hand: as in BATCH-249E (overpay a 25 invoice by paying 30: refused, the box offers Dismiss at once, and Record payment starts again). Then sign in as someone else and open the invoice. The box says the Task was refused, and that its reason is shown to the person who started it.

## Decisions (one line each)
- Question 3 (low): the stored sentence goes to the starter only. Others read "Its reason is shown to the person who started it." (in the database).
- R3(a) uses a cancelled statement (57014), not a terminated backend. A terminated backend crashes the ERP process: an unhandled pg client `error` event, which existed before this batch. A dead process stays unknown, like SIGKILL. Filed below.

## Left, with the reason
- PENDING

## Not verified
- PENDING
