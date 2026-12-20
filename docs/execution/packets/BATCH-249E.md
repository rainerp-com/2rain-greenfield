# BATCH-249E — a Task step its own door plainly refused no longer locks anyone out

Status: STOP (in progress: gates not yet complete)
CI tier: pending full
Critical: money-posting Tasks; migration `0214_task_journal.sql` edited in place (batch-only, not on main; provisional number). Branch `packet/BATCH-249E` from `origin/packet/BATCH-249L` `4ceead96e` + `origin/claude/batch-249` `a6c685779` (8e5ab071f, the message-catalog fix).

## Today, missing, slice (≤20 lines)
- **Exists.** TASKS-SURVIVE-1..3 journal every Task of two or more steps (`0214`, `task-journal.ts`, `surface-composition.ts`). A step whose input was written and never recorded done is "uncertain"; any journal with a started step blocks a new Task on its record and action (page check and `task_journal_open`); BATCH-249B refuses Dismiss while the journal was touched in the last two minutes.
- **Missing (red in batch 249: payables.spec.ts:169, receivables.spec.ts:154).** A later step refused by its own door (e.g. `RECEIVABLES_AMOUNT_EXCEEDS_BALANCE` at payment post) left a journal that counted as running for two minutes and blocked "Record payment" with "did not finish. Finish it or dismiss it first".
- **Slice.** A third unfinished state, refused, recorded in the write that follows the refused step; it is neither running nor unknown, offers Dismiss at once, never blocks; the starter's restart dismisses their own (same audit line, typed values erased). No new statement on a page or on a succeeding step; no permission, grant, change kind or AI exception.
- **Follow-ups (not built).** The Task's own refusal page still prints the generic "Task stopped … could not be verified" line under the refusal (browser specs pin the page as is); a refusal of a booking door stays unknown (no receipt under the new key, TASKS-SURVIVE-3 B1).

## What changed
- `0214`: `task_journals.step_attempt`, `refused_run`, `refused_reason` (≤ 2400 bytes, both or neither). `task_journal_step(…, attempt uuid)` records its attempt and clears a refusal. New `task_journal_refused(token, handle, run, attempt, reason)`: records refused only when that attempt wrote the step last, the run is the next one and uncommitted, its door is receipted, and no receipt exists under its key; else false. `task_journal_on_record` returns `refused_reason`; uncertain and running are false for a refused journal. `task_journal_dismiss` skips the two-minute guard for a refused journal. `task_journal_open` is not blocked by a refused journal.
- `task-journal.ts`: `step(..., attempt)`, `refused(...)`, `refusedReason` on the status.
- `surface-composition.ts`: on the failure path, a typed refusal (`typedRefusal`) of the step this attempt invoked, at a receipted door (`writesReceiptWithBusiness`), calls `refused` with a plain sentence (field rule message, plain refusal sentence, or the catalog sentence with its refusal code; never a typed value). Start: the starter's own refused journals on that action are dismissed via `task_journal_dismiss` (one call per such journal, only then); another person's refused journal does not block. Record page: "… was refused at <step>: <reason>", "Done, and staying done", "Not done", Finish (starter) and Dismiss at once.

## Proofs (sandbox PostgreSQL 16, Node 22.23.5; see Not verified)
- PENDING

## Controls `test/evidence/BATCH-249E.expected-red.json`
- PENDING

## Test it yourself (10 min)
1. Sandbox PostgreSQL (brief's setup), then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/tasks-refused.test.ts` — about 2 minutes, 6 pass.
2. By hand (demo app): open a posted invoice with a balance of 25, Record payment of 30, Review, Confirm: refused ("Operation refused (RECEIVABLES_AMOUNT_EXCEEDS_BALANCE)"). Open the invoice: the box says the Task was refused, what is done (the draft payment) and what is not, with Finish and Dismiss right away. Press Record payment again: it starts; the old box is gone. Pay 10: the balance is 15.

## Decisions (one line each)
- The refusal is recorded by its own definer call on the refusal path only (the brief's "write that follows the step"); the succeeding step path gains no statement (the step write only gains one argument).
- An attempt id (random per step write) guards the refusal against a Finish elsewhere whose write may be in flight; the database, not the page, decides.
- The starter's restart dismisses at the Task's start (pressing the action), not at Confirm, so the box goes as soon as they start again.
- The reason is stored as its plain sentence (bounded), not a code, so the box needs no catalog lookup at read time.
- Staff M1 assertion changed: a Finish refused for a changed record is now refused, not running (Dismiss at once).

## Not verified
- PENDING
