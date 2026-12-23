You are a BUILD lane for the 2rain greenfield ERP (repo arpabove/arp). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 0 of 2. Remaining gaps: (a) first permission grant is an operator step, (b) designating which accounts are inventory/clearing/cost of sales is an operator step, (c) after independent approval, activation (going live) is done by a publishing service the tests call directly, (d) some payment apply/unapply steps are service-assisted, (e) AI and Customize share one draft/review path for customer refunds only; the supplier variant is half built.
BASE: git fetch origin --tags; create your branch packet/TASKS-SURVIVE-3 from origin/packet/TASKS-SURVIVE-1 (2dedeeee6 or newer), then merge origin/packet/TASKS-SURVIVE-2 (5e54921f2). Lane TASKS-SURVIVE-1 may still push its record and small gate fixes: merge its tip once more before your final push, and never push to its branch. Never rebase, never force-push, never push main, no PR, no workflow dispatch, never enqueue.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: the repository moved to https://github.com/arpabove/arp on 2026-12-19. Hosted runners are scarce there today: dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: TASKS-SURVIVE-3. TOPIC: the two halves of "nothing is lost by a restart" become one, work for a signed-in person on the staff server, and can be switched on. Critical (money-posting Tasks, confirmation authority, migration). Record: docs/execution/packets/TASKS-SURVIVE-3.md.
Two independent reviews follow. Do them in this order, committing each:
A. Merge (review 1, answer to 10). One migration file per packet is fine (0204 and 0205 on this tree; integration renumbers); one set of ALTER ROLE lines; both hard-delete exemptions, as narrow as today.
B. Review 1 blockers B1, B2, B3, B4, all of them, together.
 - B1: a refusal before any write committed leaves no journal, no box and no typed values. Verify that EVERY door a Task step can use writes its receipt under the request key in the same transaction as its business write (booking, stock, time, work log, hosted card, payment, ledger); list them in the record; a door that does not is treated as "unknown", never as "nothing happened". No new journal while a started one exists for that record and action: the page offers Finish.
 - B2 and B3: wire it into the staff server's composition root; prove it with a REAL staff session (the passkey test helpers), two processes and SIGKILL: start on A, kill, finish on B; another signed-in person cannot finish; sign-out and idle timeout behave as the record says.
C. Review 1 others. RULINGS:
 - M1: Finish binds the values that were reviewed and confirmed, stored at Confirm, for every step not yet run. If the record has changed so that a step's own check refuses, the refusal is shown in plain words; never silently use newer prices, quantities or lines.
 - M2: the person is part of the cookie's name (a digest, not a readable id).
 - M3: Dismiss exists: the starter, or a person who holds the permission to edit that record, may dismiss an unfinished Task after a review page that lists which steps were done and which will never be done. It undoes nothing, writes an audit line (who, when, steps done), erases the typed values and frees the count. If a step's outcome is unknown, Dismiss first resolves it by its receipt.
 - M4: both sweeps run in the workflow worker that a staff deployment really starts, without giving the staff web process another login. If that worker is not part of the staff deployment, STOP on this point only, with the options, and finish the rest.
 - M5: the stored journal wins over a process's memory. M6: one-step Tasks write no journal.
D. Review 2, its list "Before STAFF_CONFIRMATION_GRANTS=issue": close items 1 to 6, each with a test; the setting STAYS OFF by default. Write the two-deploy order, and the line that reviewed values are in backups, in docs/operations/staff-signin.md.
Every silent harm (a step written twice, a step lost, finished by another person, values shown to another person, newer values used than confirmed, a wrongly swept journal) has an expected-red control with a kill that was really run. Never guess a kill.

===== REVIEW 1 (TASKS-SURVIVE-1, REVISE) =====
VERDICT: REVISE 03f3afd7d

Independent read-only review of `origin/packet/TASKS-SURVIVE-1` at `03f3afd7d` (base `a09b572f1` + `origin/claude/batch-246b` `8e8f0bb07`). Nothing was run: no test, control, migration or hosted run. All paths and lines are at `03f3afd7d`. `sc.ts` means `apps/web/src/surface-composition.ts`; `0204` means `db/migrations/0204_task_journal.sql`.

Short version. The core mechanism is sound: plan and keys written at Confirm, each step's input written before the step, the cut step resolved by its own receipt, the same request keys on Finish. The 11 kill points and the six controls are genuine. Four things block (three in the product, one CI gate):

1. Every ordinary refusal of a confirmed Task leaves a journal that nothing ever removes. It shows a false "Unfinished task" box to everyone, keeps the typed values for good, and after 50 of them that person can no longer confirm any Task.
2. The journal is not wired into the signed-in staff server, so the fix does not reach the people it is for.
3. Once it is wired there, Finish fails for every staff session: the journal is claimed inside the read-only page snapshot, where the staff session check cannot run.
4. The architecture gate is red at this head: the hard-delete rule flags the migration's two deletes.

None needs a redesign. B1 is about 30 lines, B2 one line, B3 one line, B4 a dozen lines.

Where each is live today: as submitted, the staff server has no journal, so B1 and B3 bite only in the demo root. Wiring B2 alone would ship B1 and B3 to signed-in people. Land B1, B2 and B3 together or not at all.

## Blocking

### B1. A refused Task leaves a permanent journal; 50 of them lock the person out of all Tasks
Evidence:
- The step row is written before the door is called (`sc.ts:4315-4323`), for step 0 too.
- The catch block closes the journal in one case only: a booking, work-log or (after batch-247) review-changed refusal that returns to entry on a Task without rows (`sc.ts:4540-4547`). Every other refusal returns with the journal left open: a validation rule (`sc.ts:4564-4573`, which does not even offer Retry), a non-returning booking refusal (`:4558-4562`), a clock refusal (`:4459-4475`), permission denied, a stale revision, a closed period, not enough stock, any refusal of a Task with rows.
- The sweep skips any journal that has a step row (`0204:220-222`), and no production code calls the sweep at all (grep: only the test, `tasks-survive-today.test.ts:910,917`).
- The cap counts every journal of the person (`0204:100`) and refuses Confirm at 50 with "You have too many unfinished tasks. Finish one from its record first." (`sc.ts:4199-4200`).
- The cookie has one name per record and action (`sc.ts:4922-4924`) and is set at every review (`sc.ts:3087-3091`). Reviewing the same Task again overwrites the old token; finishing the new one clears the cookie. The old journal's token then exists nowhere.
- It applies to single-step and direct-apply Tasks too (`sc.ts:4136-4140` journals every confirmed Task).

Scenario. A clerk confirms "Receive payment"; the door refuses it (amount over the balance, or a colleague saved the record a second earlier). The clerk opens the Task again, corrects it, confirms; done. The first journal stays. The record page now shows, to everyone who opens it, "Unfinished task: Receive payment was started by <name> … Done: none. Still to do: … may already be done" with a Finish button that answers "can be finished only … in the browser where they reviewed it" for ever. The typed values of the refused attempt stay at rest for ever (ruling 10 says one hour). After the 50th such refusal, every Confirm by that person is refused, and nothing can clear it: no Dismiss, the sweep will not take them, the tokens are gone.

A worse variant, before the retry finishes: the old box's Finish presents the new session's token (same cookie name), so the button acts on a different Task than the one it names.

Smallest fix (all four, about 30 lines):
- In the catch at `sc.ts:4442`: when no step of this journal has committed (`current.next === 0`) and the gateway answered with a refusal (not an unknown or transport error), check `committed(keys[0])`; if there is no receipt, `close` the journal.
- Sweep: also erase a journal with `next_run = 0`, older than the cookie life, whose first key has no receipt (the keys are in `frame->'keys'`; `0204:163-178` already does this lookup).
- Do not journal a Task whose plan has one run. It has no half-done state, and this removes most of the cost in finding M6.
- While a journal with a started step exists for this record and action (any person's: the cookie name has no person in it), do not open a new Task session for it (`sc.ts:3469`); say "finish the unfinished one first". Otherwise pressing Review on a half-done Task destroys the only copy of its token (see M2).
Caveat: the first two bullets read "no receipt" as "nothing committed". That is the same assumption the cut-step check already makes (`sc.ts:4344-4353`), and I verified it only for the generic trust service, not for the booking, stock and other doors (see "not checked"). Keep the erase to typed gateway refusals for that reason.
Add one test (a step-0 validation refusal leaves no journal and no box) and one control.

### B2. The journal is not wired into the staff server
`apps/api/src/staff-main.ts:347` starts `pilot-composition-root.ts`, whose gateways list `taskInputReview` (`pilot-composition-root.ts:211`) and no `taskJournal`. Only the demo root has it (`apps/api/src/composition-root.ts:338`). With `gateways.taskJournal` undefined every journal branch is skipped (`sc.ts:972, 3432, 4137`). For a signed-in person nothing changed: a killed counter sale is still stuck. The record says "Not verified: staff (passkey) processes" but not that the feature is absent there.
Fix: `taskJournal: createTaskJournal(pool)` in `pilot-composition-root.ts`, together with B3.

### B3. With B2 fixed, Finish fails for every staff session (by reading; high confidence)
- `claim` runs under `withTrustedRequestRead` (`packages/postgres-provider/src/task-journal.ts:140`).
- A Task POST runs inside the request's read snapshot (`apps/web/src/app-server.ts:874-877`), so that read joins it. For a staff session the snapshot is sealed `READ ONLY` right after the identity is set (`request-context.ts:729-732`); the comment there says why: "Session verification publishes a database clock observation."
- `task_journal_claim` calls `task_journal_owned`, which for a staff journal calls `platform.staff_session_principal` (`0204:81-82`), which calls `staff_observed_time()`, which does `setval` (`0047_staff_session_integrity.sql:44`). PostgreSQL refuses `setval` in a read-only transaction.
- The error is swallowed (`sc.ts:3110-3112`, `.catch(() => null)`), so the person sees "Task unavailable" and the snapshot is discarded.
- Existing code avoids exactly this: `request-context.ts:948` runs the same function with `snapshot.runOutside`.
The sandbox could not see it: the demo identity has `staff_session = false`, so the branch never ran. `open`, `step`, `done`, `close` and `committed` use their own read-write transaction and are not affected.
Fix: `claim` uses `withTrustedRequestTransaction` (as `committed` does at `task-journal.ts:181`). Prove it with one staff-session test of open, kill, Finish; ruling iii's control then becomes possible too.

### B4. The hard-delete rule is red at this head (CI gate, not a production defect; by reading)
`packages/dev-tooling/src/architecture-boundaries.ts:171` scans `apps`, `db` and `packages`, `.sql` and `.json` included (`:46`), and flags every `DELETE FROM` as `AUTH006_HARD_DELETE` except the staff login retention statement (`:434-447`). 0204 has two: `task_journal_close` (`0204:188`) and the sweep (`0204:225`); both are also in `db/schema.snapshot.json`. This branch does not touch the rule. TASKS-SURVIVE-2 added a 14-line exemption for its own sweep statement. So `test/architecture/dependency-boundaries.test.ts:48` ("the greenfield repository satisfies executable architecture boundaries") fails here; the lane's gate list did not include the architecture suite.
Fix: the same narrow exemption for these two statements in `\d{4}_task_journal.sql` and the snapshot, with a line in the test at `:186`. Deleting session rows is right; the rule only needs to be told.

## Medium (fix in this packet or record as owed before the first tenant)

### M1. Finish does not run exactly what was reviewed for the steps not yet started (attack 2)
Typed values, the plan, the keys, the rows chosen and the committed steps' read-backs are as confirmed. The record and its lines are not: `resumeTask` re-reads the record and reloads the composition as they are now (`sc.ts:3131-3151`) and does not store the reviewed ones in the frame (`sc.ts:4146-4158`). Remaining step inputs are built from that fresh data (`sc.ts:4229-4261`: `context`, `withRow(current.data, …, row.record)`). The same-process Retry uses the snapshot taken when the Task opened. `applicable` is not checked again, and the popup revision check is skipped once confirmed (`sc.ts:3580`).
By reading: I did not name a counter-sale step that binds a price or quantity from the record or a line, and the test changes nothing between kill and Finish. Not required this round if the record states it as a limit; required before the first tenant.
Scenario: a Task whose step 2 binds an amount or a line price from the record; killed after step 1; a colleague edits that field; Finish posts step 2 with the new value while the review the person confirmed (and `frame.prepared`) shows the old one. A deleted line gives "A task row is unavailable." for good. What stops the rest is only each door's own state and revision check.
Fix: put the reviewed record and the Task's row records into the frame and bind from them on Finish, as Retry does. Or refuse Finish when the record is not at the revision the last committed step left, and say so.

### M2. Reviewing the same Task again overwrites the half-done Task's token
Same cookie name per record and action, with no person in it (`sc.ts:4922`), set on any review (`sc.ts:3087`). On a shared computer a second clerk who reviews the same Task on the same record overwrites the first clerk's token. Where the Task is still offered after a partial run (an owner-built Task with no state condition, or a kill after step 0 that did not change state), pressing Review once makes the half-done journal unfinishable for ever. Fixed by the last bullet of B1.

### M3. No Dismiss, and "only the starter" is absolute (ruling 6 not built)
A journal whose Finish is refused for good stays on the record page for everyone and counts toward the 50: a release published in between (`sc.ts:3122-3129`; frequent where the owner uses Customize), a period closed, a stale read-back revision, a starter who lost the permission or left, a cleared or expired cookie (7 days), another browser. The record page stays usable; nothing else on it is blocked. The text is honest for the release case. But the half-done sale can then be finished by nobody, and the box never goes away. The record lists Dismiss as a follow-up; ruling 6 made it part of the journal's end. Owed before the first tenant; after B1 it is rare enough not to block alone.

### M4. The sweep is never run
`platform.task_journal_sweep` has no caller outside the test. A journal opened whose first step row was never written (kill between open and step 0) keeps the confirmed values for ever, not one hour. TASKS-SURVIVE-2 runs its own sweep from the worker pool (`confirmation-grant-store.ts:83` on that branch); add this one beside it at integration.

### M5. Stale in-memory session shadows the journal; the cut-step check is dropped too early
- `sessions.get(token)` wins over the journal (`sc.ts:3417, 3432`). After two servers have both touched a Task, the slower one keeps a session whose `next` is behind; a Finish routed to it is refused by `task_journal_step` (`0204:131`) for up to an hour, until that session ages out (`sc.ts:3413-3415`). Nothing is written twice.
- `delete current.uncertainRun` runs before the receipt check is awaited (`sc.ts:4343-4348`). If that read fails once, Retry replays the step with its key; a door that refuses a same-key replay (stock posting) then refuses until the memory session ages out.
Fix: on `finish`, or when `step` is refused, drop the memory session and claim again; delete `uncertainRun` only after the check answered.

### M6. Cost
Each journal call is its own transaction on the runtime pool (begin, identity, call, commit; for staff the identity step also locks the session row). Per Task: open, close and a display-name read; per step: `step` and `done`. A one-step Task goes from 1 to 5 transactions; the 11-step sale adds 24. Every record page view adds one read (`sc.ts:978`). Not journaling one-run Tasks (B1) removes the common case. The journal failing refuses Confirm with the review kept and nothing run (`sc.ts:4189-4205`): correct.

## Low

- L1. Cookie. Set at review, 7 days, never cleared when a review is abandoned (`sc.ts:3087-3091`), about 85 bytes each. Roughly 180 abandoned reviews in a week reach Node's 16 KB header limit or the browser's per-site cookie limit; unlikely, but the failure is every request refused. `Secure` depends on the Node socket being TLS (`app-server.ts:1974-1976`); behind the trusted ingress it is not set, while the staff cookies are `__Host-` and always `Secure` (`apps/api/src/staff-protocol.ts:113`). The token alone is useless without the person's session, so this is hygiene. Use `__Host-` and `Secure` in the staff root.
- L2. The cut-step re-read guesses the record: `input.recordId`, else the receipt's `recordId` (`sc.ts:4349-4352`), with `includeArchived: false` (`:4359`). A door whose read-back is another record, or a step that archives, ends in "The committed step cannot be read back." and a stuck journal, not a wrong write (the read-back query is per entity and must return exactly that id). A receipt without a `recordId` on an input without one falls through to a same-key replay.
- L3. `task_journal_on_record` checks tenant and environment only (`0204:194-207`); the gate is its single caller, after the record was read under policy (`sc.ts:972-978`). Row labels and the starter's name go to anyone who can open the record; a person who can open the record but not see its lines would see line names in "Still to do". No typed value is returned.
- L4. A repeated `open` for the same token after a lost reply hits the primary key and answers "could not be saved" until the Task is restarted; the orphan has no step, so only M4 keeps it.
- L5. The log test proves the role setting (`SHOW`) and two direct calls. No real Task ran while `log_statement = all`, so "no typed value reached the PostgreSQL log" is proved for the setting, not for the Task path. 0204 does not set `log_error_verbosity = 'terse'` as 0047 and 0116 do; the functions raise fixed messages and check size before the CHECKs, so I found no path that prints a row.
- L6. `COMPOSITION_TASK_UNAVAILABLE` now always says "opened on a server that has restarted since…" (`message-catalog.ts:158`), also when the true reason is an archived record or a foreign token.

## Answers to the ten attacks

1. Nothing twice, nothing lost. Holds by reading for the doors I traced. Finish reuses the confirmed keys (`sc.ts:3183`), and a same-key write is serialised and answered from its receipt (`postgres-trust-service.ts:232-266`). A committed-but-unrecorded step is found by its receipt (`0204:163-178`); receipts are insert-only and exist only for accepted writes. Two Finishes, or a Finish while the first process is slow, meet at the same key: one writes; the other gets the receipt, or a conflict on doors that refuse replay. `task_journal_step` refuses a run already recorded done (`0204:131`). There is no lease, so the loser may show an error on a Task that did finish (M5). Voided, paid, archived, period closed, permission lost: each remaining step goes through the gateway under today's policy and the door's state check; the journal then stays (M3). A release in between: refused, stated, permanent (M3). Not run: any two-server race; the payment lost-reply case.
2. Not fully: M1.
3. Who can finish or read. Principal, tenant and environment come from the transaction's trusted settings, not from an argument (`0204:75-80`); for staff those settings are themselves set from the verified session (`request-context.ts:1008-1020`). The token is 256 random bits, kept only as a digest. Another person holding the cookie gets nothing (test c, control ii). Another tenant or environment: the digest lookup is scoped (`0204:78-79`). Shared computer: the cookie outlives sign-out, but the principal compare stops the next person. The staff session check is the broken part (B3).
4. Disclosure: labels, starter name and times only (`0204:194-207`, control v). See L3.
5. Private values: no table privilege, no policy, forced row security; values are returned by `claim` and `step` only to the starter presenting the token. Size refusals carry fixed messages. Erasure and growth are where it fails: B1, M4. A journal refused for good: M3.
6. Cost: M6.
7. Migration. Definer functions with `search_path = pg_catalog, pg_temp` and schema-qualified calls; `REVOKE ALL … FROM PUBLIC` on both tables and all nine functions; execute grants to `north_star_runtime` (seven) and `north_star_workflow_worker` (sweep) only; the internal helper is granted to nobody. Forced row security with no policy means the functions work only because their owner bypasses it. That is the existing pattern: `platform.staff_sessions` is forced with a policy for the identity login only (`0045_staff_signin.sql:96-99`), and the definer `staff_session_principal` reads it for the runtime login. `ALTER ROLE … SET log_parameter_max_length` needs a superuser; 0047, 0116 and 0130 already do it. Deletes are of session rows, but the hard-delete rule flags them: B4.
8. S0. `reviewExpired` matches only `SemanticOperationConfirmationGrantError` (envelope, signature, payload; `semantic-operation-gateway.ts:1014-1052`). A same-server claims mismatch is `SemanticOperationConfirmationStaleError` (`:1009`) and keeps its old answer. "Review again" re-posts what the same browser posted, minus `confirmationGrant` and `confirmed`, HTML-escaped (`surface-runtime.ts:7207-7224`); it lands on the ordinary review path, which derives and validates again, so it carries nothing the person could not type. Not checked: whether a linked step can throw that error class after the main write committed, which would make "Nothing was changed" false at `surface-runtime.ts:4392`.
9. Tests and controls are genuine. Real second process, SIGKILL, a trigger that holds the journal's `done` update after the business commit for each of the 11 runs, amounts and stock asserted, Finish pressed again writes nothing. Each control's anchor is in the source once and the stated red is plausible. One wording limit: `step-input-written-first` removes the write altogether and goes red through `task_journal_done`'s guard (`0204:150`); it proves "never run without a written input", not the order, and no kill point sits between the write and the door. Not a false control. No existing test is weakened: the design test's case c is flipped, not deleted, and its control renamed. The file is picked up by its `// postgres-suite: postgres-sales` tag (`package.json:212`). Gaps: no refusal case (B1), no staff session (B3), no changed record (M1), no two-server race, the log test (L5). `CLASSIFIED` rose by 3 for six controls: the gate counts only migration-targeted entries (four here); three are classified and the `ALTER ROLE` one is pinned by hand in `PINNED_UNCLASSIFIED` (`expected-red-live-target.test.ts`).
10. Integration: below.

## Integration (ports by meaning)

Note: `origin/packet/TASKS-SURVIVE-2` is at `1562f2bce` now, not `4d5a596a4` (three later commits pin controls).
- Migration number: all four branches add a `0204` (`confirmation_grants`, `bank_completion_review`, `staff_review_requests`, this one), batch-247 goes to 0206, STAFF-APPROVAL-MERGE-1 to 0205. Renumber and regenerate `db/schema.snapshot.json`; never merge it by hand.
- The four `ALTER ROLE` lines are identical in TASKS-SURVIVE-2 (`:103-106`). Harmless twice; keep them in one migration, and move this packet's control `runtime-login-logs-no-parameters` to whichever file keeps the line (its anchor is the text).
- Hard-delete rule: TS-2's exemption in `architecture-boundaries.ts` and the one B4 asks for sit in the same loop; keep both, each tied to its own file name and statement text. `PINNED_UNCLASSIFIED` gets this packet's `ALTER ROLE` pin and TS-2's two; if the `ALTER ROLE` lines end up in one migration, one of the duplicate controls goes.
- Counters are sums, not picks: `expectedTableCount` (base 304; this +2, TS-2 +1, batch-247 +4, STAFF-APPROVAL +2), `CLASSIFIED` (base 1374; this +3, TS-2 +3, batch-247 +36, STAFF-APPROVAL +20), `SURFACE_MESSAGE_CODES.length` (this 68; the others still 67).
- `surface-runtime.ts`: TS-2 adds `resolveConfirmationGrant` before a grant's input is read and throws `SemanticOperationConfirmationGrantError` for an expired or unknown row. Keep those calls inside the two places S0 catches (`:4188`, `:4392`) so ruling 14 holds. Then reword `OPERATION_REVIEW_EXPIRED`: "drawn by a server that has restarted since, or by another server" becomes untrue for a 60-minute expiry or a new sign-in.
- `docs/operations/staff-signin.md`: this packet's "Until confirmation grants are stored…" paragraph and TS-2's "Confirmation pages across servers and restarts" section describe the same thing; keep one, and keep this packet's sentence on open Tasks, boards, drafts and cursors.
- `surface-composition.ts` with batch-247: its `reviewChanged` refusal joins `refusal` with `returnsToEntry: true` in the same catch block, so the journal `close` at `:4540-4547` must still cover it. Its `reviewed.carried` changes `current.inputs` before the frame is written: fine. TS-2 does not touch this file; Task steps keep in-process grants (ruling 2).
- `pilot-composition-root.ts`: batch-247 rewrites the `taskInputReview` line; add `taskJournal` there (B2).
- `request-context.ts`: three independent additions (`staffSessionHandleParameter`, `issueConfirmationGrantRow`, `callStaffReviewFunction`); none changes `staffSessions` or `staff_session_principal`. STAFF-APPROVAL-MERGE-1's 0204 wraps `staff_session_principal`; the B3 fix must be re-checked against it.
- `erp-process.ts`: both add to it (output capture here, the grant setting in TS-2); keep both.
- Sweep: schedule `task_journal_sweep` beside TS-2's `confirmation_grant_sweep` (M4).
- `app-server.ts` with STAFF-APPROVAL-MERGE-1: different hunks (`:445` there, `:850` and `writeHtml` here); check `writeHtml` still emits the cookies after the merge.

## What I did not check

- Nothing was run. B3 is by reading PostgreSQL's rule for `setval` and the code path; it needs one staff-session run.
- The inside of each door beyond the generic trust service: that booking, stock-document, inventory-posting, time-entry, work-log and hosted-card writes put their receipt under the request's own key in the same transaction as the business write. I saw that each inserts into `semantic_operation_receipts`, not the key or the transaction boundary.
- Any concurrent run (two Finishes, a Finish against a live process).
- Whether each control goes red for the stated reason, the gates and the `@@GATES@@` / `@@CLAIM@@` placeholders (known), the 80-line limit, Node 22.22.2.
- The size of a 100-line Task's frame against 256 KB (the record says not measured).
- The state-writer census and tenant completeness tests against 0204 (the hard-delete rule: read, see B4).
- Who owns the functions in a real deployment beyond the precedent above.
- The fragment (dialog) path beyond seeing that task fragments also answer through `writeHtml`, which emits the cookie.
- The other three branches beyond their file lists, counters, migrations and the hunks named above.

===== REVIEW 2 (TASKS-SURVIVE-2, ACCEPT; its two empty controls and the architecture pin are already fixed at 5e54921f2) =====
VERDICT: ACCEPT 4d5a596a4

Independent read-only review of `origin/packet/TASKS-SURVIVE-2` at `4d5a596a4` (S2a `a51102e1b`, S2b `1669d6c37`), against the brief, the record and the 16 rulings of `TASKS-SURVIVE-DESIGN-1`. Nothing was run. Paths and lines are at `4d5a596a4`.

Short version: **the code is acceptable. I found no production defect, and with the setting off the behaviour is today's.** The authority design is right and meets rulings 1, 3, 4, 9, 13 and 15. I also found no control that passes falsely. What the ACCEPT rests on, so it can be overruled: two of the seven controls are declared with no test they kill, so they certify nothing yet, and the tool refuses them loudly instead of passing them; I treated that as unfinished evidence (the known CONTROLS_RESULT gap), not as a false control. If "a required control (ruling 16 vii) that names no victim" counts as blocking, read this as REVISE with the three items below as the whole fix list.

## Must do before this lands (evidence and integration; no production code)

### B1. Two controls certify nothing: `kills: []`
`test/evidence/TASKS-SURVIVE-2.expected-red.json`: `confirmation-grant-rendered-is-stored` (ruling 16 vii, required) and `confirmation-grant-single-use-id` both have `"kills": []`. `test/helpers/expected-red.mjs:394-397` refuses that as `EXPECTED_RED_KILLS_MISSING` (the tool's own F2 negative control, `scripts/check-expected-red.sh:278`). The manifest cannot be validated or run as it stands.
- (vii) is probably genuine once filled: with `if (this.storedGrants) return token;` the survive test's "carries only `g2.` grants" (`confirmation-grant-survive.test.ts:191-195`) should red. Run it and declare the kill.
- `single-use-id`: **do not fill this one by guess; by reading it stays green under its mutation.** With a fresh random id on every read, a re-press in `confirmation-grant-stock.test.ts` (always the same request key, `:100-118`) attests a new grant row (`document-stock-executor.ts:401-416`), `inventory_lock_document_grant` finds it and, because a spent grant already exists for the source record, takes the replay path (`0099:66-81`); the test counts only consumed grants (`:48-50`), still 1 fact and 1 post. So nothing in the packet proves that the stored `single_use_id` is what keeps a grant single use; for stock it is the spent-source rule.
Smallest fix: fill (vii) from a real run. For single use add one case on a door where the grant id carries it (invoice Issue or journal, `0076:99-118`): the same stored page pressed with a **new** request key after the first post, expected `approvalSpent` / `approvalRequired` and one posting; point the control at it. If that is left for the switch-on work, delete the entry and say so in the record.

### B2. The architecture pin for migration controls is red on this SHA
`test/architecture/expected-red-live-target.test.ts` pins `CLASSIFIED = 1374` and 26 names in `PINNED_UNCLASSIFIED`, and asserts `entries.length === CLASSIFIED + PINNED_UNCLASSIFIED.length`. Migration-targeted entries at the base `e4c06f9d9`: 1400 (= 1374 + 26, counted). This packet adds 5 (the five 0204 entries) and did not touch that file, so the count is 1405 and the test fails. `confirmation-grant-runtime-login-issues` mutates a GRANT and `confirmation-grant-issuer-log-parameters` an ALTER ROLE; GRANT entries are pinned by name after a hand check today. The record's "gates green in lane" is not true for the last commit: `scripts/regen-shared.mjs` (it regenerates `CLASSIFIED`) was not run after the manifest was added. Both sibling branches move the same pin (1410, 1393), so this is regenerated at the batch anyway; the hand pin of the two unclassified names is the part that needs a person.

### B3. Migration 0204 is taken three times
`origin/claude/batch-247` (`cac1fd58e`) has `0204_bank_completion_review`, `0205`, `0206`; `origin/packet/STAFF-APPROVAL-MERGE-1` (`f29b5e702`) has `0204_staff_review_requests`, `0205_staff_approver_raise`. Renumber this one after whichever lands first (the manifest's five `file` paths, the snapshot and the record with it). The hard-delete exemption is by name (`\d{4}_confirmation_grants\.sql`), so it survives.
Merge-tree (textual, not run):
- with batch-247: one conflict, `test/architecture/tenant-completeness.manifest.json` (305 here, 308 there; append the row, sum the count).
- with STAFF-APPROVAL-MERGE-1: conflicts in `apps/api/src/pilot-composition-root.ts`, `packages/postgres-provider/src/request-context.ts` and the same manifest. Its pool-size changes are on other pools (the staff drafting runtime pool and the activation verifier), not the approval pool.
- Neither branch adds a place that issues or verifies a confirmation grant (grep of both diffs for `issueOrdinaryGrant`, `issueConfirmationGrant`, `assertConfirmationGrant`, `reviewedInput(`: nothing), so no rendered grant escapes `renderConfirmationGrant` after the merge.
- Shards: the only shared one is `postgres-116`: this packet's survive test (150 s) and batch-247's `fixed-assets-product.test.ts` (110 s). This packet's other files are in `postgres-117` (200 s) and `postgres-135` (40 s); STAFF-APPROVAL-MERGE-1 adds to 156-159 only. Budgets not checked.

## The 16 rulings

| # | Verdict | Evidence |
|---|---|---|
| 1 | Met | `0204:39` no table privilege; `:64-65` issue to `north_star_approval_issuer` only; `:82-83` read to `north_star_runtime` only; `confirmation-grant-store.ts:31-32` refuses without the approval pool; no attest/consume function touched |
| 2 | Met for the 8 listed sites; control unmeasured (B1); one unstated extra | All 8 wrapped: `surface-runtime.ts:3473, 4211, 6741, 6930, 9218`, `board.ts:539`, gateway `:1471, :1707`. In-request issuers untouched (`surface-composition.ts:4012`, `document-editor.ts:3105, 3261`, `serving-gateways.ts:489`, `measure-page.ts:67`, agent `session.ts:2656`). Unstated: the assistant's Issue plans call `prepareIssueConfirmation` (`operations-agent/src/session.ts:1900, 2451`), so with issuing on they write a row and hold a `g2.` token in the plan across requests (M3) |
| 3 | Met by design; proof partial (stated) | `single_use_id` = old `grantId` (`gateway :968-981`, store `:66`). Attest is `ON CONFLICT (grant_id) DO NOTHING` and consume locks the row (`0076:79-87, 99-118`; `0099:59-64, 125-130`), so two servers cannot both consume. Run: Archive, Receive, Take from stock. Not run: Issue, payment apply, unapply (record says so). No control proves it (B1) |
| 4 | Met | One read at `gateway :2100`; `#verifiedClaims` reads `#resolvedGrants` keyed by view then token (`:1159-1166`); executors unchanged. Three stated pre-reads before the gateway (`surface-runtime.ts:4157, 6690, 6884`); the gateway's read is skipped when already resolved (`:919`) |
| 5-8 | Not this packet (S1) | Record says so |
| 9 | Met | Both functions verify a non-null session with `platform.staff_session_principal` (`0204:54, 75`); read needs digest + tenant + environment + person + session equality (`:80-81`); nothing lists rows. Record does not claim RLS protects |
| 10 | Function met; **not running in a staff deployment** (stated) | `0204:87-97`; only `composition-root.ts:287` (demo scheduler) registers it. `staff-signin.md` says so. Backup/WAL sentence is in the migration header and the operations note, not in the record |
| 11 | Met | Size refused in the function with a fixed message (`0204:52-53`); `ALTER ROLE` on both logins (`:103-106`); test greps the server log under `log_statement=all`. I found no path that prints a failing row: every NOT NULL input is checked first (`:49-51`), the size CHECK repeats the function's test |
| 12 | Departure, partly stated | No fallback: met. Cap 500 not 50: stated, reasonable (every site writes a row on a submitted review form, not on a page view). "Typed values kept" on a failed write: **not met and not stated**: `surface-runtime.ts:4226-4228` turns any failure (cap, database down, size) into `OPERATION_CONFIRMATION_REQUIRED` 422, which is also the wrong reason (L1) |
| 13 | Met | Default accept (`serving-gateways.ts:165-171`), `STAFF_CONFIRMATION_GRANTS` (`staff-main.ts:37-42`), start refused without the approval login (`serving-gateways.ts:179-182`), rollback stated |
| 14 | 60 minutes by database clock met (`0204:48, 81`); wording and kept values not built (stated as S0) | Sign-out sentence is in the record |
| 15 | Met; wiring demo-only (stated) | Definer, worker only, 1..10000, `SKIP LOCKED`, count. Indexes `:35-36` (the third index in the ruling was for Tasks) |
| 16 | Partly | (i)-(iv) present and genuine; (v), (vi) are Task controls (S1); (vii) empty (B1). `tasks-survive-today.test.ts` cases a, b were not flipped; a new file proves the new behaviour instead. Reasonable while the default is off, but the record does not say it. Payment lost-reply not run (stated) |

## Answers to the attack list

**2. Setting off.** `renderConfirmationGrant` returns the token unchanged (`gateway :963`); HMAC verify is byte-for-byte the old path. Differences on the first deploy, all benign: a confirm carrying a token shaped `g2.<43 chars>` costs one indexed read and is then refused with the same error class as before; the approval pool is 4 not 2; `north_star_runtime` stops logging bound parameters (operators lose parameter values in slow-query logs); the demo scheduler calls the sweep once a minute on the workflow worker login (each worker's poll is caught on its own, `worker-scheduler.ts:15-20`, so a failing sweep does not stall booking-due or reversal work). A forged or stolen row: a row can only be written by the approval issuer login through the function; that login can already attest money and stock, so nothing new. A holder of only the runtime login cannot write one (42501, tested) and cannot read one without the 256-bit page token. A stolen page token needs the same person and, for staff, the same live session, which is tighter than today's HMAC (person only, no expiry).

**3. Runtime login.** Cannot write. Can call `confirmation_grant_read` with any tenant, person and session it likes; the function trusts those arguments, and that is by design (ruling 9, M3 of the design read): the token is the secret, and it is never in the database (only its sha256) nor in the log. No RLS policy and no `north_star.*` setting decides anything; the table has FORCE RLS with no policy and the definer's owner bypasses it, as `0099:36-40` and `0079:45` already do. Note the reverse: a database or backup reader who has the digest and the runtime login can call the read function and get `reviewed_input`, which they already hold from the backup; they still cannot present a grant to the application.

**4. One read per request.** The cached claims are compared on every use against the operation, target record, expected revision, input digest, release id, content hash and fence of the call being verified (`gateway :1139-1153`), exactly as HMAC claims were; a token resolved for one operation fails the compare for another. The cache is keyed by the per-request view object and the exact token, and views are built per request (`request-runtime-view.ts:1012`). A child view (`issueRecordWriterChildView`) has no cache entry, so a stored grant is refused there (fail closed); I found no page grant that is verified under a child view. Company is bound through the record and revision as before.

**5. Single use.** Nothing that was single use depended on process memory: the authority held no used-token set before or after. Stock, bill/invoice, journal and booking single use live in the attest/consume functions keyed by the grant id, with a row lock, so two servers race on one row and one wins. Payment apply/unapply are as today: the grant id is the retry key; the "second deliberate application after a lost reply" hazard is unchanged and still unrun. New, and better: a page now dies after 60 minutes; before it lived until the process did.

**6. Private values.** `reviewed_input` is in the table (up to 64 KB), bound as a parameter only, out of the server log for both logins, not in error text, not in `pg_stat_statements` (parameterised). It was previously inside the page token; it is now absent from the page. Backups, WAL and replicas keep it until their retention ends (said in the migration and operations note). `log_parameter_max_length` is a superuser-level setting: only a superuser (or a role given SET on it) can alter it for a role, and the logins themselves cannot raise it for their own session; `log_parameter_max_length_on_error` a login could raise for itself, which only affects its own statements. The migration login already sets these on three other roles (`0047:23-25`, `0116:5-7`, `0130:12-13`), so it has the right wherever those ran. Unlike those three, 0204 does not set `log_error_verbosity = 'terse'`; I found no failing-row path, so this is a nice-to-have.

**7. Migration.** Owner is the migration role; `search_path = pg_catalog, pg_temp` on all three functions and every object is schema-qualified; EXECUTE revoked from PUBLIC then granted to exactly one login each; no `ALTER DEFAULT PRIVILEGES` exists in the migrations. The hard-delete exemption is as narrow as it says: only a file named `NNNN_confirmation_grants.sql` or the snapshot, and only the exact text `DELETE FROM platform.confirmation_grants g USING doomed WHERE` (`architecture-boundaries.ts:437-461`). Growth: see M1.

**8. "A working staff deployment already has the approval login."** True for any deployment that confirms an invoice, stock document, journal or booking: `staff-services.ts:14` passes it, `staff-main.ts:369-371` hands it on, and the executors refuse without it (`open-item-capability-executor.ts:765`). Not true for a deployment that only uses generic records; there `issue` stops the ERP at start with a clear message, which is the right failure.

**9. Tests.** Real: two spawned servers plus one in-process, `child.kill('SIGKILL')` (`erp-process.ts:63`), restart, lost reply on three servers with a receipt count of 1. No existing test was edited (only helpers gained an optional argument). Controls (i)-(iv) and the log control mutate the live 0204 text and each names a specific failing assertion. Weak spots: the session test never reads with a **live** staff session (it proves only the two refusals; the record admits it); B1.

## Before `issue` may be set in a staff deployment

1. **Sweep running there** (M1). The staff ERP is given "no other login" and the staff worker does not call the sweep; someone must decide which process holds `north_star_workflow_worker` for it.
2. **A real passkey session issues and confirms a stored page**, on two ERP servers, including after the session's 30-minute idle rule and after sign-out (expected: refused).
3. **Issue (bill, invoice), payment apply and payment unapply across two servers**, each with a lost reply and with a second press under a new request key (B1's missing case). State what payment apply does on a second deliberate application.
4. **A booking door and a linked-step move with a stored grant** (today by reading only).
5. **The assistant's Issue plan** (M3) approved in a later request, staff session.
6. **S0 wording**: an expired or failed review says so and keeps the typed values (L1), otherwise the first cap or database hiccup reads as "confirmation required".
7. Deploy 1 on every ERP server first; B1-B3 done; controls actually run and the result in the record.
8. Owner line on backups: reviewed values are now on disk and in backups for a day plus retention.

## Findings

### M1 (Medium, staff, setting on). Rows and their private values are never erased in a staff deployment, and the cap check slows with them
Only the demo scheduler sweeps. In staff, every review leaves a row with up to 64 KB of reviewed values for ever (ruling 10 unmet there), and `confirmation_grant_issue` counts the person's live rows by scanning **all** that person's rows through `confirmation_grants_person` and filtering on `expires_at` in the heap (`0204:56-57`). Scenario: a clerk doing 200 reviews a day has 50,000 rows after a year; each new review reads them all. Stated in the record as a follow-up; it must be done before switch-on. Smallest fix: run the sweep from the staff worker (or give the ERP a sweep through its own narrow function); optionally make the index `(tenant_id, environment_id, principal_id, expires_at)`.

### M2 (Medium, evidence). B1 and B2 above. Not production defects.

### M3 (Low-Medium, setting on). Assistant Issue plans become stored grants; unstated and untested
`session.ts:1900, 2451` get their grant from `prepareIssueConfirmation`, which now renders. The plan keeps the `g2.` token in process memory and confirms in a later request on a different view. It works only if the planning and the approving request carry the same person and the same session digest (`0204:81`); for an AI-employee context I did not establish which session, if any, is bound. It also counts against the 500 cap for whichever principal the plan runs as. Fails closed. (Release verification is not affected: it builds its own authority with no store, `release-verification-service.ts:559-561`.) Smallest fix: test it; or keep agent plans on the process token (they are process-bound anyway), with one line in the record.

### L1 (Low, setting on). A failed row write is shown as "confirmation required" and drops typed values
`surface-runtime.ts:4226-4228` (same shape at the other sites). Cap reached, database unavailable and oversized input all become `OPERATION_CONFIRMATION_REQUIRED` 422. Ruling 12 asked for a plain refusal with the values kept. Fix with S0.

### L2 (Low). Record corrections
"gates green in lane" (B2); controls placeholder (B1); say that cases a and b of `tasks-survive-today.test.ts` were left as the default-off proof; say the assistant path (M3); put the backup/WAL sentence in the record, not only the migration.

### L3 (Low). The cap is a count then an insert
Two concurrent reviews can both pass at 499. Harmless (the cap is a brake, not a boundary); no fix needed.

### L4 (Info). 15 minutes inside 60
The kernel attestations still expire 15 minutes after **confirm**, not after review, so the 60-minute page life does not lengthen them. No change.

## What I did not check

- Nothing was run: no test, control, migration, typecheck, regen or CI. B2 is by counting manifest entries at the base (1400) plus the five added here, and by the file not being in the diff; I did not execute the test.
- Whether the five migration entries classify or need pinning one by one (only that GRANT and ALTER ROLE kinds are pinned by hand today).
- Whether `single-use-id` really stays green under its mutation (reasoned from `0099`, not run).
- Staff session digests: whether `application_digest` changes during a session (a rotation would expire open reviews early; fail closed).
- The view object identity from the gateway into each of the six executors and the linked-step runner (the stock test proves it for document stock; booking, ledger, open item, custody and linked steps by reading the call shape only).
- jsonb round trip of `reviewed_input` beyond reasoning: key order changes, and the digest is recomputed from the read-back value; a `\u0000` in a reviewed string would refuse the review.
- Shard time budgets after the merge; the 200-line and gate rules of the brief; the semantic content of the STAFF-APPROVAL-MERGE-1 conflicts.
- Managed PostgreSQL without a superuser migration login (the `ALTER ROLE ... SET log_parameter_max_length` would fail the migration loudly; three earlier migrations do the same).
