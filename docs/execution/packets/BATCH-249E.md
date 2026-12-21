# BATCH-249E — a Task step its own door plainly refused no longer locks anyone out

Status: STOP (superseded: BATCH-249F carries this work with the review's R1 fixed, a late stock commit marked refused; its gates and the batch's full run cover it)
CI tier: full https://github.com/arpabove/arp/actions/runs/50675249833
Review of `4e17ca6fd`: REVISE (R1: a second attempt could be recorded refused, for example after a stock lock timeout; R2: stale snapshot; R3: missing proof). All three were fixed and proven in BATCH-249F, which also carries this branch into batch 249; see `BATCH-249F.md`.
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
- `tasks-refused.test.ts` (new, 5 subtests, 6 pass with the parent, ~95 s): rulings 1-2 (counter sale refused at its reservation, `FULFILLMENT_RESERVATION_SHORTAGE`: `refused_run` set, on-record uncertain/running false, box "was refused at counter reserve … : Operation refused (FULFILLMENT_RESERVATION_SHORTAGE).", done/not-done lists, Dismiss and Finish at once; database Dismiss at once, 0 unknown); ruling 3 (invoice Record payment 30 on a 12.50 balance, refused at post: Record payment again starts, journal gone, one audit line by the starter, done 1 / never 1 / unknown 0, typed reference erased; refused again, then the manager starts and confirms theirs (2 refused journals, mine untouched, no audit line), a payment start dismisses only the starter's); ruling 4 (first step committed and its answer lost: receipt 1, "may already be done", start refused with the old sentence; SIGKILL while the step's own sales-order write waits: receipt 0, same), ruling 4 database (a later attempt clears the refusal and is running; the stale attempt and a receipt under the key each get `false`); ruling 5 (Finish runs the step again under a new attempt, refused again, still refused, Dismiss offered).
- `tasks-survive-today` 13/13 (12 subtests + parent), `tasks-survive-staff` 8/8 (7 + parent), each changed only as below.
- Browser (`--workers=1`, two suites at a time at most, PostgreSQL through the docker shim, Chromium headless shell 1243 under the pinned 1228 path): `receivables.spec.ts` 1/1 and `payables.spec.ts` 1/1 unchanged (alone, then in the suite); operations 12/12; inventory 12/12; rules 7/7; customization 3/3; customization-fields 2/2; customization-orders 3/3; SURFACES; COMPOSED; DEFAULT.
- Architecture: `expected-red-live-target` 13/13 (CLASSIFIED regenerated), `surface-runtime-seam` 8/8, `dependency-boundaries` 1-11 pass (hard-delete exemptions for the journal included; 12-15, harness kill/signal removal of the ephemeral cluster, need Docker and time out here), `repository-hygiene` 12/13 (9, a lock-wait deadline, sandbox). Unit `task-dismiss-edit` 2/2.
- Typecheck green (NODE_OPTIONS=--max-old-space-size=5120); ESLint and Prettier clean on every touched file; `regen-shared --check` current; `expected-red validate` OK (4678 entries, 417 manifests); `git diff --check origin/main HEAD` clean.

## Changed tests (each where the ruling changes them)
- today g: the direct `task_journal_step` call passes the new attempt argument (signature).
- staff M1: a Finish refused for a changed record is now refused, not running: asserts "and was refused at" and no "is still running"; the backdating of `touched_at` before Dismiss is gone (ruling 2: Dismiss at once). Running Tasks keep the two-minute wait (today h, unchanged, green).

## Controls `test/evidence/BATCH-249E.expected-red.json` (5, each reproduced red and restored with `expected-red.mjs run`)
- `b249e-refused-is-never-running` (on-record running ignores refused: 2 killed, rulings 1-2 and 5); `b249e-restart-dismisses-own-refused` (start does not dismiss the starter's own: ruling 3 killed); `b249e-others-refused-blocks-no-one` (open blocked by a refused journal: ruling 3 killed); `b249e-no-refusal-over-a-receipt` and `b249e-no-refusal-over-a-later-attempt` (ruling 4 database killed).
- Re-pointed at moved text, same mutants: `b249b-dismiss-refuses-running-task` (red, 1 killed); `tasks-survive-step-input-written-first` (red, but it also kills today h, added by 249B and not declared; by reading the mutant writes no step input, so h finds no journal on the base too (not run there); BATCH-249D `3fce0562c` declares it).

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
- The lane's own gates were not finished here; BATCH-249F ran them on the joined head, and the batch's full GitHub run covers every file.
