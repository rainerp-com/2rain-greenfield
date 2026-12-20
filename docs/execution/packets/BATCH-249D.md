# BATCH-249D — batch 249's page work brought back under its ceilings, except Confirm's transactions (25 / 21)

Status: STOP (task: confirm transactions 25 / 21: each of a Task's journal boundaries is one statement outside a transaction; hosting them in existing transactions means the gateway's live-decision transactions)
CI tier: pending full
Critical: money-posting Tasks, confirmation authority, `db/migrations/0214_task_journal.sql` (batch-only, edited in place; no new migration) · Branch `packet/BATCH-249D` from `4ceead96e` · No ceiling raised or lowered.

## Start (evidence, missing, slice, follow-ups)
- Cause proven with the request work meter (per-statement trace, base `origin/main` `445dcc0cf` against `4ceead96e`). Pages: `task_journal_on_record` was read after the snapshot took the module role (RESET ROLE, role check, read, SET LOCAL ROLE); open asked it 3 times (2 repeats). Confirm: `viewer_display_name` with a role switch (+3), eight journal transactions (open, 3 steps, 3 dones, close) of 7 statements each (BEGIN, login check, identity, call, COMMIT, RESET ROLE, RESET ALL: +56, +8 tx), the result page's journal read with a switch (+4). HOLD-EDIT and POSTING-RULES add nothing measured here.
- Built, ways 1-4 in order: (1) one journal write per boundary: the opening carries run 0's input, the run that committed goes with the next run's input, the last with the end; (2) that write is one statement, `platform.task_journal_write`, outside any transaction; (3) the journal read is first in the page's snapshot (no role switch), once per snapshot (memo), only on records with an action of 2+ steps or over rows; the finishing statement returns the record's other unfinished Tasks for the result page; (4) a request's later snapshot reuses the grants its verified epoch fixes (Confirm's repeated grant read).
- Follow-ups (listed): the 4 remaining Confirm transactions (below); a budget-hosted control once the budget is green.

## Before and after (page-budget, sandbox PostgreSQL 16, warm load; measured / ceiling)
| page | main 445dcc0cf | batch head 4ceead96e | this branch |
| --- | --- | --- | --- |
| sales order detail statements | 55 | 58 | 56 / 56 |
| task: open statements, repeats | 43, 0 | 49, 2 | 44 / 46, 0 / 0 |
| task: review statements | 43 | 47 | 44 / 46 |
| task: confirm transactions, statements, policy reads, repeats | 21, 299, 17, 18 | 29, 362, 17, 18 | **25 / 21**, 302 / 302, 16 / 17, 17 / 19 |
| purchase order detail statements | 35 | 38 | 36 / 38 |

## Why 25, and what removing 4 would cost (the STOP)
The four left are a 3-run Task's boundaries: open+input 0, done 0+input 1, done 1+input 2, done 2+end; each is one statement, so one implicit transaction. Ways 1-4 cannot fold them into an existing transaction: at those points Confirm's only read-write transactions are the gateway's S1 live-decision transactions, and after the last step returns there are none (the result snapshot and the live-policy check are read-only). Options: (a) a "companion" statement that rides the next runtime transaction (couples the journal into policy decision transactions; needs its own fault test that no step commits while its input is unwritten) plus a receipt-triggered end on `semantic_operation_receipts` (a trigger on a trust table, Critical; receipted last steps only) — about a day and a Critical read; (b) an orchestrator ruling of +1 Confirm transaction per journal boundary (here 25), as S1 was ruled. Statements already meet 302.

## Claims
1. Every page in the budget is within all ceilings except task: confirm transactions (3 runs, identical numbers).
2. A Task's journal is written in exactly runs+1 statements, none of `open/step/done/close` sent apart (counter sale: 11 runs, 12 statements).
3. The authority checks stay in the database: `task_journal_write` refuses any login but the unprivileged `north_star_runtime` (session_user, pg_roles), resolves a staff handle with `staff_session_principal(…, true, foreground)` as the write envelope does, sets tenant/environment/person for that transaction only; each nested function keeps its own checks. No grant widened (EXECUTE to `north_star_runtime`, like its siblings); an AI-employee context is refused.
4. A crash at any point leaves done / may be done / never done: cut before a boundary committed (all 11 kill points), a held boundary that commits after its process died (k), Finish does exactly the rest, one sale, stock once.
5. The result page's grants come from the request's first snapshot only at the same epoch and identity; a policy change between snapshots still refuses the request.

## Decisions
- A statement the database already holds commits after its process dies (an explicit transaction rolled back): the kill helpers now also end the held backend, so "before the journal recorded it" stays exact; test k covers the other outcome.
- The opening now carries run 0's input, so an "opened, no step" journal no longer arises; the sweep keeps its branch (test e builds one directly).
- Starter name read inside the database (`viewer_display_name`).
- Minimal edits in other topics' files: `current-policy.ts` (one call), `request-context.ts` (`callTrustedDefiner`, `memoAtEpoch`), `surface-runtime.ts` (read journals first), `customer-credit-refund.test.ts` fake handle (+3 lines).
- Schema snapshot regenerated with a C-locale sandbox cluster on which `check:schema` passes for the unchanged base (en_US does not).

## Controls (`test/evidence/BATCH-249D.expected-red.json`)
- batch-249d-one-journal-statement-per-boundary -> claim 2 (the committed run written in a statement of its own): red (k, l killed) and restored.
- The page-budget test cannot host it while its base is red (the runner requires a green base). Claims 3 and 5 rest on doubled guards (nested checks; epoch refusal and keyed memo), so no single mutation reds them; not controlled.
- Re-run here, each red then restored by `expected-red.mjs run`: TASKS-SURVIVE-2 6/6, -3 8/8, -1 6/6 (finish-keeps-request-keys on the step-7 head; the other five on the final head). TS-1 step-input-written-first re-pointed (moved text; its mutation now kills 10 tests: b-f, h-l). TS-1 record-status-has-no-values declares test i, which already failed it on the unchanged base (BATCH-249B's test).

## Gates (sandbox PostgreSQL 16, fake docker, Node 22.23.5)
- page-budget 3/3 runs identical, red only on confirm transactions. tasks-survive-today 15/15 (incl. new k, l), tasks-survive-staff 8/8, confirmation-grant-rows 6/6, -stock 6/6, -survive 7/7, read-snapshot 3/3, hold-edit 6/6, hold-edit-customer-decide 1/1, posting-rule-step 3/3.
- typecheck clean; eslint and prettier clean on touched files; unit files of touched modules 546/546; architecture files naming them 135/139, the 4 red are fake-docker matrix/lock tests that fail the same on the unchanged base; `expected-red validate` OK; `regen-shared --check` current; `check:schema` PASS; `git diff --check origin/main HEAD` clean.

## Test it yourself
1. Sandbox PostgreSQL per the brief; `PATH=/tmp/fakebin:$PATH node --import tsx --test test/performance/page-budget.test.ts`: the table prints; only `task: confirm: transactions 25 exceeds 21` fails.
2. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/tasks-survive-today.test.ts` (~6 min): `# a counter sale of 11 runs wrote its journal in 12 statements`; eleven "killed after write N … finished, one sale"; `# the held boundary committed after its process died: finished, one sale`.
3. In the demo: Counter sale on a sales order, Review, Confirm, stop the server mid-way, restart, open the order: "Unfinished task", Finish completes it once.

## Not verified
- No CI run (no workflow dispatched). Node 22.23.5 ran, not the 22.22.2 pin (no digest test touched). Mixed fleet (a server writing the old per-step journal beside a new one) not run: the old functions remain and keep their grants.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BATCH-249D","base":"4ceead96ea19ea17aebdbdd7e05be7825eba72f2","head":"8356d7bb54974cb96677cd3d1e26b1e2ec66b086","changedPaths":["apps/web/src/surface-composition.ts","apps/web/src/surface-runtime.ts","db/migrations/0214_task_journal.sql","db/schema.snapshot.json","packages/postgres-provider/src/current-policy.ts","packages/postgres-provider/src/request-context.ts","packages/postgres-provider/src/task-journal.ts","test/evidence/BATCH-249D.expected-red.json","test/evidence/TASKS-SURVIVE-1.expected-red.json","test/postgres/tasks-survive-staff.test.ts","test/postgres/tasks-survive-today.test.ts","test/unit/customer-credit-refund.test.ts"],"symbols":[{"path":"apps/web/src/surface-composition.ts","name":"journalsCanExist"},{"path":"apps/web/src/surface-composition.ts","name":"readTaskJournalsFirst"},{"path":"apps/web/src/surface-runtime.ts","name":"TASK_WRITING_STAGES"},{"path":"packages/postgres-provider/src/request-context.ts","name":"callTrustedDefiner"},{"path":"packages/postgres-provider/src/request-context.ts","name":"ReadSnapshotHandle"},{"path":"packages/postgres-provider/src/task-journal.ts","name":"TaskJournalBoundary"},{"path":"packages/postgres-provider/src/task-journal.ts","name":"journalStatus"}]}
```
