You are a BUILD lane for the 2rain greenfield ERP (repo arpabove/arp). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 0 of 2. Remaining gaps: (a) first permission grant is an operator step, (b) designating which accounts are inventory/clearing/cost of sales is an operator step, (c) after independent approval, activation (going live) is done by a publishing service the tests call directly, (d) some payment apply/unapply steps are service-assisted, (e) AI and Customize share one draft/review path for customer refunds only; the supplier variant is half built.
BASE: git fetch origin --tags; create your branch packet/BATCH-249F from origin/claude/batch-249 (d6ab00f76 or newer: the landing branch), then merge origin/packet/BATCH-249E. Never rebase, never force-push, never push main, no PR, no workflow dispatch, never enqueue. Never push to another lane's branch.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: the repository moved to https://github.com/arpabove/arp on 2026-12-19. Hosted runners are scarce there today: dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: BATCH-249F. TOPIC: the final join of batch 249: refused Tasks (BATCH-249E) with the review's fixes, and the fewer-statements journal (BATCH-249D). Critical (money and stock Tasks). URGENT: this is the only thing batch 249 waits for.
ORDER OF WORK
 1. At once, without waiting for anyone: on 249E's head, fix R1, R2 and R3 of the review below, and make "refused only" certain in the database (task_journal_dismiss takes the starter's restart as refused-only, so the database and not the page decides). Push after each.
    R1 exactly: in task_journal_step, when the step's row already exists and the journal is not recorded refused at that step, store no attempt, so the journal stays unknown; and INVENTORY_POSTING_LOCK_TIMEOUT (and every other timeout, cancel, serialization or connection failure) is never a refusal. Make typedRefusal an allow-list by meaning: say in the record which codes are certain and why. Prove R1 with a real case: attempt A holds its stock posting open, Finish is served by a second server and times out on the lock, then A commits: the journal is never refused, a new Task stays blocked, and stock moves once. Expected-red controls for the SQL half and for the app half.
 2. The lanes BATCH-249E and BATCH-249D are still running. Merge their later commits as they come (git fetch; a lane is finished when its record says BUILT). If 249E's later work touches what you fixed, yours wins.
 3. When 249D is BUILT, merge it by meaning, never by text: J1 to J6 of the review. In particular task_journal_write passes the attempt, the status mapper carries refusedReason, and the page treats a missing value as not refused (test != null, with a unit test). If 249D is not BUILT by 18:30 UTC, look at its head: if its page-budget work is complete and green, join that head and finish what is missing yourself.
 4. page-budget.test.ts green with NO ceiling raised (page-budgets.ts untouched); the refusal path may cost its own statement, a succeeding step may not.
SPEED: do not start your own copy of work another lane is doing; run long suites two at a time at most; the batch needs a correct head more than a long record.
TESTS on the final head: page-budget, every tasks-survive* and tasks-refused file, confirmation-grant*, staff-receipt-payable, posting-rule-step, the PostgreSQL files that drive a multi-step Task, and all Playwright configurations that drive Tasks (operations, composed, inventory, rules, customization*); payables.spec.ts and receivables.spec.ts unchanged. Report every red that is also red on the base as such, with both outputs.
Gates: typecheck, eslint ., prettier --check ., architecture files that name what you touched, unit files of the touched code, expected-red validate, every control of BATCH-249D/E/F and TASKS-SURVIVE-1/2/3 whose file or anchor you changed run red, regen-shared --check, pack --check, git diff --check origin/main HEAD. Schema snapshot regenerated once on the joined tree, from a C.UTF-8 cluster whose check:schema PASSES on the unchanged base (en_US in the sandbox swaps two overloads).
Record docs/execution/packets/BATCH-249F.md: at most 80 lines, Status on line 3 (BUILT only when done), "CI tier: pending full" on line 4; it answers R1-R3, J1-J6 and the review's lower findings one by one (fixed, or left with the reason). See that the records of 249D and 249E end truthful too. Push after every step.

THE REVIEW OF BATCH-249E (4e17ca6fd):
VERDICT: REVISE 4e17ca6fd (two blockers: R1 a narrow way to post stock twice, R2 a stale schema snapshot; R3, the missing proof, rides R1's fix)

Independent read-only review of `origin/packet/BATCH-249E` at `4e17ca6fdeeca0677c7a1d01fb9dd6ee3b60a6aa`, diff `a6c685779..4e17ca6fd` (11 files, +1194/-36). Nothing was run: no test, control, migration or container. The head was fetched again at the end and had not moved. Everything is by reading `git show` / `git diff`; one trial merge with `origin/packet/BATCH-249D` (`46403372f`) was computed with `git merge-tree`. `sc.ts` is `apps/web/src/surface-composition.ts`; `0214` is `db/migrations/0214_task_journal.sql`; line numbers are at `4e17ca6fd`.

Short version. The design is right and small: a refusal is recorded by one definer call on the failure path, the database decides, and the payment case that was red is handled. The database check has one hole: "this attempt wrote the step last" does not show that an earlier attempt of the same step has ended. Where the second attempt is refused for a reason that is not about the step itself (a lock wait that timed out), a step that then commits is recorded as refused, stops blocking, and can be done again. The fix is about three lines of SQL. The schema snapshot was not regenerated.

## Blocking

### R1. A step that may still commit can be recorded as refused (answer to question 1: yes, one way)

- `task_journal_refused` (`0214:251-267`) accepts when: the caller's attempt is the last writer of the step input, the step is the next one and not marked committed, the door is receipted, and no receipt exists under the step's key at that instant.
- `typedRefusal` (`sc.ts:3186-3212`) counts every `InventoryPostingError` as the door's own no. Stock posting turns a lock wait of 15 seconds into `INVENTORY_POSTING_LOCK_TIMEOUT`, an `InventoryPostingError` (`inventory-posting-service.ts:296`, `:1468`, `translateInventoryPostingError` `:11176`, code `55P03`).
- Concrete failure:
  1. A two-step Task posts stock at step 2 on server A. The posting is slow (a long document, a stalled disk) and holds the stock locks. Or A's answer was lost and its transaction is still open.
  2. The person presses Finish on the record page (offered to the starter at any time, `sc.ts:5524-5527`). It must be served by another server, or by A after A's own request has ended (lost answer): while A's request is alive A answers "busy" (`sc.ts:3762`, `:4138`). `task_journal_step` records the new attempt (`0214:196-197`). The door is called with the same key, waits on the same stock locks, and after 15 seconds answers `INVENTORY_POSTING_LOCK_TIMEOUT`.
  3. `sc.ts:4903-4927` calls `refused`. The new attempt is the last writer and A's receipt is not committed yet, so the journal is recorded refused.
  4. A's posting commits. If A then writes "done", the mark goes stale and the harm is limited to the seconds in between. If A's answer was lost, or A died after sending COMMIT, the journal stays "refused" for good, with a committed step. (A killed earlier just rolls back; then the refusal is true.)
  5. The page says "was refused … Not done: <the step>", Dismiss is immediate, and Record again is open to everyone (`0214:158`, `sc.ts:3875-3903`). The person does it again under new keys: the stock moves twice. Before this batch that journal was "running" or "unknown" and blocked.
- The same hole is open, less likely, for a typed refusal raised before the door's own lock on the generic path while an earlier attempt is in flight (policy changed, release changed, review stale: `SemanticOperationPolicyDeniedError`, `BusinessWriteFenceError`, `SemanticOperationConfirmationStaleError`). Inside the door the generic path is safe: it waits on the key's advisory lock (`trust/postgres-trust-service.ts:479-493`) and then sees the earlier receipt.
- Payments are not exposed to the lock-timeout form: the settlement door waits on the key's advisory lock with no lock timeout (`settlement-capability-executor.ts:876`, `:1542`). The batch's own case is handled: `RECEIVABLES_AMOUNT_EXCEEDS_BALANCE` is an `InventoryPostingError` code (`inventory-posting-error.ts:24`), so it is typed, and its door is receipted.
- The other cases you named are safe as built:
  - Lost answer, SIGKILL, cancelled statement or timeout with no second attempt: the failure is not typed, or nobody is alive to call `refused`; the journal stays unknown.
  - A refusal thrown after the business write: the receipt exists, `refused` returns false (`0214:259-262`; control `b249e-no-refusal-over-a-receipt`).
  - A stale attempt after a Finish elsewhere: refused by the attempt compare (control `b249e-no-refusal-over-a-later-attempt`).
  - Booking doors: never recorded refused (`sc.ts:4918`, and `0214:255`).
- Fix (smallest): a refusal is certain only when no earlier attempt of this step has an unknown outcome.
  - In `task_journal_step`: when the step row already existed and the journal was not recorded refused at this step, store no attempt (`step_attempt = NULL`), so `refused` answers false and the journal stays unknown. A fresh step, and a Finish or Retry after a recorded refusal (ruling 5), keep working as now.
  - Also drop `INVENTORY_POSTING_LOCK_TIMEOUT` from what counts as a refusal on this path: it means "busy", not "no".
  - Add the test in R3 and a control on the new condition.

### R2. The schema snapshot is stale: `check:schema` will be red

- `db/schema.snapshot.json` is not in the diff. At the head it still holds `task_journal_step(token text, handle bytea, step_run integer, step_input jsonb)`, and has no `step_attempt`, `refused_run`, `refused_reason` or `task_journal_refused` (grep at `4e17ca6fd`: one hit, the old signature).
- `0214` changes a table, two function signatures (`task_journal_step`, `task_journal_on_record`) and adds a function. Regenerate the snapshot from a cluster whose `check:schema` passes on the base, as the brief says.

### R3. Ruling 4 is proven only for a process that dies (not a blocker by itself; a condition of R1's fix)

- `tasks-refused.test.ts:628-728` proves "answer lost" and "SIGKILL" by killing the server (`B.kill()` at `:660` while the write waits on a held lock). A dead server never reaches the new code, so both cases pass with or without ruling 4's checks.
- Nothing tests a server that stays alive and gets an unknown failure (connection ended while the step's write waits), or a second attempt refused while the first is still open (R1). No control reds if `typedRefusal(failure)` or `writesReceiptWithBusiness` is removed from `sc.ts:4908,4918`.
- Add: (a) the step's backend is terminated while held, the server lives, the journal stays unknown and blocks; (b) the R1 sequence with a held first attempt, the journal stays unknown; (c) one control on the app-side `typedRefusal` condition.

## Question 2: the automatic dismissal

- Only their own: yes. It passes `may_edit = false` (`sc.ts:3890`), so `task_journal_dismiss` allows the starter only (`0214:305`).
- Only a refused one: decided by the page from a status read a moment earlier (`sc.ts:3875-3880`), not by the database. It is safe today because any step write touches the journal and the two-minute guard then refuses the dismiss (`0214:307`), and a failed dismiss leaves the block in place (`sc.ts:3897-3903`). Make it certain: give `task_journal_dismiss` a "refused only" argument for this call. It also removes join hazard J3 below.
- Same audit row: yes, it is the same function; the test checks who, done and never (`tasks-refused.test.ts:587-591`) and that the typed values are gone (`:596`).
- Concurrent Finish: safe. A Finish that already wrote its step clears the refusal and the dismiss is refused as running. A Finish that has only claimed loses the journal and its step write is refused before the door. The one unsafe case is R1's.
- Where it runs: on the POST that starts the Task, after the Task was found available (`sc.ts:3840-3857`), not at Confirm. A person who opens the Task and leaves has still erased their refused journal. That matches the ruling's words; the record must say it.

## Question 3: the stored sentence

- No typed value found. Sources (`sc.ts:3219-3233`): an owner's field rule message, the fixed-table sentences of `plain-refusals.ts`, or the catalog sentence plus the refusal code. The unique-value sentence names the field's label, not the value (`module-runtime-interpreter.ts:18343`).
- Shown to every reader of the record (`0214:341-354`), where before only the starter saw it. Low findings, none blocking:
  - A field label, or "already has this value on another active record", reaches a reader who may not see that field.
  - Collect's sentence gives a count of the customer's open records (`docgen-collect.ts:847`).
  - Another person's refusal code is shown (for example `RECEIVABLES_AMOUNT_EXCEEDS_BALANCE`).
  - Smallest fix if you want none of it: return the sentence only to the starter and to people who may edit; others read "was refused".
- Size: `left(reason, 600)` against a 2400-byte check; cannot overflow.

## Question 4: migration 0214

- Absent from main: yes. `origin/main` (`445dcc0cf`) ends at `0209`; `git log origin/main -- db/migrations/0214_task_journal.sql` is empty.
- Grants: `task_journal_refused` and the five-argument `task_journal_step` are revoked from PUBLIC and granted to `north_star_runtime` only (`0214:200-201`, `:268-269`). No grant widened.
- `search_path = pg_catalog, pg_temp` on the new function; SECURITY DEFINER; ownership through `task_journal_owned`, so tenant, person and a staff session's handle are checked as for every other journal write.
- RLS: no table added, the three columns sit on `task_journals` (forced RLS, no policy), read only through the definer functions.
- Snapshot: wrong (R2).
- `task_journal_done` does not clear `refused_run`; correct, because the mark only counts while it equals `next_run`.

## Question 5: tests and controls

- Ruling 2: proven (`tasks-refused.test.ts:309-380`; control `b249e-refused-is-never-running`).
- Ruling 3: proven for both halves (`:552-626`; controls `b249e-restart-dismisses-own-refused`, `b249e-others-refused-blocks-no-one`).
- Ruling 4: the database half is proven (`:730-794`, two controls); the rest is R3.
- All five control anchors occur once and each removes what its claim names. `CLASSIFIED` 1486 to 1490 matches the four SQL controls.
- `payables.spec.ts` and `receivables.spec.ts`: not in the diff, unchanged. Whether they are green is not shown; the record's proofs are PENDING.
- `tasks-survive-today.test.ts`: only the fifth argument (`:1553-1567`). Nothing weakened.
- `tasks-survive-staff.test.ts:637-655`: the assertion "no Dismiss while it may be running" after a refused Finish is replaced by "was refused, Dismiss at once". That is the ruling, and the running case keeps its proof in `tasks-survive-today.test.ts:1139-1157` (case h: "is still running", no Dismiss, the database refuses). It is also R1's shape (a Finish on another server refused), so after R1's fix check it still reads refused: it will if B's Finish is the first writer of that step.
- Re-anchored, kills unchanged: `b249b-dismiss-refuses-running-task`, `tasks-survive-step-input-written-first`.

## Question 6: joining with BATCH-249D (46403372f, unfinished)

Trial merge: conflicts in `sc.ts`, `task-journal.ts` and `TASKS-SURVIVE-1.expected-red.json`; `0214` and both test files merge by text.

- J1, silent and fatal. `0214` merges cleanly, and 249D's `task_journal_write` then calls `platform.task_journal_step(token, handle, next_run, next_input)` with four arguments (merged `0214:209`) while only the five-argument one exists (`:231`). plpgsql does not check that at CREATE, so the migration applies and every step write fails at run time. `task_journal_write` needs an `attempt` argument, in its signature, grant, the TypeScript call and the snapshot.
- J2. 249D replaces `step()` and `done()` with one `write()` at three places (the opening with run 0, the loop, the end). `current.attempt = randomUUID()` sits in the conflicted hunk. Every `write` that carries a next step must set and send the attempt, the opening one too; otherwise a stale attempt from the previous step is compared.
- J3. 249D builds statuses from JSON in `journalStatus()` and caches them (`answered`). It has no `refusedReason`. The page tests `journal.refusedReason !== null` (`sc.ts:3878`, `:3902`, `:5537`), which is true for a missing value: every journal would read as refused, be offered for automatic dismissal and stop blocking. The compiler catches the mapper only if the interface conflict is resolved 249E's way. Map `refused_reason`, and test `typeof … === 'string'`.
- J4. 249E's `refused()` uses the envelope `write` helper that 249D is replacing with `callTrustedDefiner`. Keep `refused` a separate call on the failure path; do not fold it into `task_journal_write`.
- J5. 249D defers "done" of step n into the write of step n+1, and on failure writes the pending "done" alone. `refused` requires `next_run` to equal the refused step, so that write must precede the `refused` call. Check the order after the join.
- J6. The control `tasks-survive-step-input-written-first` is re-anchored by both; write its anchor against the joined text. 249D's snapshot lacks 249E's changes and the reverse: regenerate once after the join.
- Budgets: 249E adds no statement to a succeeding step or to a page read. The start adds a name read and one dismiss only when the starter has a refused journal there; the failure path adds one call.

## Lower findings

- L1. A refused journal past step 1 is never swept and keeps what was typed until someone dismisses it; another person's stays on the record with no end date.
- L2. "Done, and staying done" for the payment case is a draft payment. Each restart leaves one more draft. The record must say so.
- L3. The stock-document door attests in its own transaction before posting (`document-stock-executor.ts:416`), so "nothing of that step committed" is not exact there. No stock or money moves.
- L4. A lock timeout shown as "was refused" reads as a business no (covered by R1's fix).

## What the record must say

- Proofs with real counts: `tasks-refused` (6), `tasks-survive-today`, `tasks-survive-staff`, the two browser specs unchanged and green, the nine browser configurations the brief names, `page-budget.test.ts`, and each control run red.
- That `0214` is edited in place, is not on main, and that the snapshot was regenerated (and from which cluster).
- Ruling 4's limit after R1: a second attempt at a step whose first outcome is unknown stays unknown.
- The dismissal happens on starting, not on Confirm; the earlier draft stays.
- Who reads the stored sentence.
- That it was finished without BATCH-249D, with J1 to J6 owed at the join.
- Not verified: two servers at once, booking refusals (stay unknown), the generic refusal page still printing "could not be verified".

## Not checked

- Nothing was run.
- Every sentence source behind `SEMANTIC_OPERATION_INPUT_INVALID`; I sampled collect, bill and generate.
- Whether a step's receipt can be written under a person other than the starter (approval paths).
- `tasks-refused.test.ts` beyond its structure, assertions and the ruling-4 cases.
- 249D's own correctness; only the join.
