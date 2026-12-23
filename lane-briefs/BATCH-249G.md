You are a BUILD lane for the 2rain greenfield ERP (repo arpabove/arp). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 0 of 2. Remaining gaps: (a) first permission grant is an operator step, (b) designating which accounts are inventory/clearing/cost of sales is an operator step, (c) after independent approval, activation (going live) is done by a publishing service the tests call directly, (d) some payment apply/unapply steps are service-assisted, (e) AI and Customize share one draft/review path for customer refunds only; the supplier variant is half built.
BASE: git fetch origin --tags; create your branch packet/BATCH-249G from origin/packet/BATCH-249F (ad399abe0 or newer). Never rebase, never force-push, never push main, no PR, no workflow dispatch, never enqueue. Never push to another lane's branch.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: the repository moved to https://github.com/arpabove/arp on 2026-12-19. Hosted runners are scarce there today: dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: BATCH-249G. TOPIC: "task: confirm" from 25 transactions to at most 21 by grouping one invocation's live permission decisions; and the review's F1-F4. Critical (authorization, Tasks). URGENT: this is the last thing batch 249 waits for.
RULING on the live-decision rule ("every decision on Confirm's write path is read live in its own transaction"): LIVE means read from the database after this invocation began and outside the page's snapshot. It does not mean one transaction per decision. So:
 1. The decisions one invocation takes before its door may come from one live read (one transaction, or one statement that returns the person's grants), taken after the invocation began, and used for that invocation only. The decisions taken after the door (read-back) may share a second live read taken after the door; never reuse the first one there.
 2. Nothing is carried from one invocation, step, request, person, tenant, environment, company scope or release to another. Each step of a Task is its own invocation.
 3. Unchanged: which decisions are taken, their inputs, their order, the DENY and its wording, the policy version recorded for each, the attestation, and every check the door makes in its own write transaction. All decisions of one shared read carry the same policy version; if today a version change between two decisions is refused, it still is. Say what today's door re-checks of permission and policy epoch, and show that the time between the decision and the write is not a new hole (a permission withdrawn after the decision and before the write: same outcome as today, with a test).
 4. An AI employee's decisions stay live one by one, exactly as now (its off switch), and so does any caller with a narrower delegation unless you prove equality.
 5. No connection is held while application code waits for another connection of the same pool (pool deadlock): read, release, then decide. A record mutation keeps using its own write transaction.
 6. The gain must be general (every gateway invocation), with no special case for a Task, a surface or a capability. No new grant, role or SECURITY DEFINER function.
 Target: page-budget.test.ts green, page-budgets.ts untouched. If it lands between 21 and 25, use the review's item 3 (the receiving door's command read joined to its posting), then item 2. If it still cannot be met, STOP with the meter's list of every transaction. Report the numbers of every flow before and after.
REVIEW FINDINGS: F1 (never close the journal on a resumed session; Dismiss or the sweep resolves it) with a two-server test and a control; F2 (a Task cut to one step while a journal is unfinished: the box is shown and can be dismissed) with a test; F3 (each kill of that control gets its own reason back); F4 (when the last journal write fails after every step committed, the page says the Task is done, checked by its receipt, and never "moved on") with a test.
ALSO: the note "a terminated database backend crashes the ERP process" (older than this batch): find the missing error listener on the pool or client; if it is a few lines, fix it here with a test (terminate an idle and a busy backend; the process lives and the next request works); otherwise describe it exactly in the record.
OTHER LANES: BATCH-249D and BATCH-249F are still writing their records and controls. Merge their later commits as they come; do not repeat their work. You own the gateway, policy and the F1-F4 changes.
TESTS on the final head: page-budget; every tasks-survive*, tasks-refused, confirmation-grant* file; every PostgreSQL file that names current policy, permission withdrawal, delegation, AI employee, workflow identity or approval limits (list them with git grep; one or two at a time); test:unit, test:integration, test:compiler; the operations and inventory Playwright configurations. Expected-red controls: decisions served from the page snapshot; the pre-door read reused after the door; a read reused for the next invocation; an AI employee's decision grouped. Every existing control whose anchor you move is re-pointed with the same mutant and run red.
Gates: typecheck, eslint ., prettier --check ., architecture files that name what you touched, expected-red validate, regen-shared --check, pack --check, git diff --check origin/main HEAD; schema snapshot only if SQL changes.
Record docs/execution/packets/BATCH-249G.md: at most 80 lines, Status on line 3 (BUILT only when done), "CI tier: pending full" on line 4. Push after every step.

THE REVIEW OF BATCH-249F (2dd525bd8):
VERDICT: ACCEPT 2dd525bd8 as code (no blocking defect found; R1-R3 and J1-J6 are fixed). It is not landable yet for one reason the lane already states: page-budget "task: confirm" is 25 transactions against 21, and that cannot be closed inside the journal's own files (question 4).

Independent read-only review of `origin/packet/BATCH-249F` at `2dd525bd8`, diff `d6ab00f76..2dd525bd8` (25 files, +2828/-324), with BATCH-249D (`3fce0562c`) joined. Nothing was run: no test, control, migration, meter or container. Everything is by reading `git show` / `git diff`. `sc.ts` is `apps/web/src/surface-composition.ts`, `0214` is `db/migrations/0214_task_journal.sql`, `tj.ts` is `packages/postgres-provider/src/task-journal.ts`; line numbers are at `2dd525bd8`.

Findings, none a reason to hold this head: F1 (the first-step close has R1's shape; older than this diff but it ships in this batch, the fix is two lines, and the lane must reopen that file for the budget anyway, so it should ride that change), F2 (a Task changed to one step hides its unfinished journal but still blocks), F3 (one control's reasons were loosened), F4 (a failed last journal write tells the person the Task "moved on" when every step is done).

## 1. BATCH-249D's journal change

What it does: each Task boundary is one autocommit statement, `task_journal_write` (`0214:164-201`, called at `tj.ts:219-252`). Confirm's statement opens the journal and stores step 1's input. Each later one records the step that just committed and stores the next step's input. The last one records the last step, erases the journal and returns the record's other unfinished Tasks for the page.

Authority of the new statement: equal to the envelope it replaces, not wider.
- It checks the login is the unprivileged `north_star_runtime` (`0214:169-173`), as `assertRuntimeLoginRole` does.
- For a signed-in person it verifies the session handle resolves to that person with the same arguments the envelope uses (`0214:176-177` against `request-context.ts:1177-1192`).
- Without a session it trusts tenant, environment and person from the ERP login, as the envelope's plain `set_config` does (`request-context.ts:1202-1215`).
- The settings are transaction-local, so they end with the statement. Each inner function keeps its own checks. Granted to `north_star_runtime` only (`0214:202-203`).
- An AI employee's context is refused (`request-context.ts:950-953`). I found no path by which one reaches a page Task; say so in the record.

Where a server can die, lose an answer or race. "Twice", "lost", "shown wrong":

| Point | What the journal holds | Result |
|---|---|---|
| Confirm's statement cut before it commits | nothing | Nothing ran, no box. Correct (`tasks-survive-today` e). |
| Confirm's statement commits, answer lost or server dies | journal with step 1's input, nothing ran | Box says "did not finish … may already be done" and blocks a new Task there. Finish runs it once; Dismiss records "never" (correct for a receipted door). **Changed**: before, a journal with no step did not block and was swept in an hour; now it blocks until Finish or Dismiss, and is swept after 7 days. Honest, never twice. Write it in the record. |
| Server dies inside a door | step n written, not done | As before: Finish asks the receipt. |
| Door n committed, "done" still in memory (`sc.ts:4912-4916`), server dies | step n written, not done | Finish finds the receipt and reads the record back (`sc.ts:4834-4866`); Dismiss lists it done by its receipt (`0214:323-327`). The sweep keeps it. This window existed (one statement wide); it is now as wide as the read-back and the binding of the next input. For a booking step, with no receipt, Finish replays the door under the same key and Dismiss says "unknown", as before. |
| Boundary statement (done n + input n+1) cut | as the row above | Same. |
| Boundary statement commits, server dies before door n+1 | n done, n+1 written | Shown "may already be done" though it was not started. Finish runs it once. Dismiss: "never". Correct. Proven both ways by `tasks-survive-today` k. |
| Boundary statement fails while the server lives | step n not recorded done | `tj.ts:250` turns every failure into a journal refusal; `sc.ts:4939-4950` then does not rewrite "done" and drops the session ("moved on"). Finish resolves by receipt. Safe. |
| Last statement fails | last step written, not done | F4. Safe: the box blocks, Finish finds the receipt and closes. |
| Last statement commits, answer lost | no journal | F4. The Task is complete; the page says it moved on. The same exposure existed on the old "done" write. |
| Finish on another server while this one is between steps | step n not done | B finds n's receipt and goes on; both servers may call door n+1 with the same key. The door's own idempotency decides, as before 249D (there is still no lease). "Done" is idempotent; the second finishing statement is refused ("moved on"). No step twice. |

- "Done" is never written for a step that did not commit: it is set only after the door answered success (`sc.ts:4912`) or after the receipt check and read-back (`sc.ts:4860`).
- The stored input still precedes its door, and a rewritten step keeps the first input (`0214:239-246`).
- Not shown done when it is not: the finishing statement records the last step and erases in one transaction.

The finishing statement's answer for the page (`0214:192-199`, `tj.ts:240-247`, `:488-489`): computed inside the same transaction after the erase, with the person set, so `started_by_me` and the starter-only sentence are right. Kept per request view only (`WeakMap`), for that record only. No staleness beyond the request.

The epoch memo (`request-context.ts:413-443`, `current-policy.ts:287`):
- It lives on the request's `ReadSnapshot` object (`request-context.ts:477`, one per request, `:368`), so it cannot cross requests, sign-ins or tenants. The key also carries epoch, tenant, environment and person.
- It holds one thing: the person's grant rows (`current-policy.ts` `readPrincipalGrants`: memberships, roles, permission grants). All three tables bump the epoch on any change (`0025_current_authorization.sql:89-97`).
- Every snapshot of a request must see the first one's epoch or the request is refused (`request-context.ts:779-782`, unchanged). So a permission change mid-request cannot be served stale.
- It is used only for reusable read decisions. Decisions on the write path stay live.
- Release: the memoised rows do not depend on the release.

Reads (`sc.ts:1052-1078`, `surface-runtime.ts:834-843`, `:3258-3272`): the record's journals are read once, first in the page's snapshot, and only where `journalsCanExist`. See F2.

## 2. R1

- Proofs read: the two-server subtest asserts the stored attempt is null, no refusal, a new Task blocked and stock moved once (`tasks-refused.test.ts:924-1030`), so the control on the rule kills it for its declared reason. The cancelled-statement subtest keeps the server alive (`:1035-1058`); a cancelled stock posting is wrapped in a typed class, so it does exercise the allow-list. The staff case still reads "was refused" because A is cut before step 2's input is stored, which makes B's Finish the first writer (`tasks-survive-staff.test.ts:618-625`).
- The null attempt: fixed in the database (`0214:234-242`). The attempt is stored only when this write created the step's row, or the journal is recorded refused at that step. Otherwise it is NULL and `task_journal_refused` answers false (`0214:288-290`). I walked: a second server while the first is slow; a Retry after a lost answer; two Finishes after a recorded refusal (the second clears the first's attempt); the first attempt's own late refusal after a second attempt. All stay unknown. Ruling 5 (refused, Finish, refused again) still records.
- With that rule, a typed failure on a stored attempt can only be about that attempt's own transaction. A refusal thrown after its commit is caught by the receipt check (`0214:294-297`).
- The allow-list (`apps/web/src/task-refusal-certainty.ts`, `sc.ts:3220-3222`): it is a deny-list inside the typed classes. It is the second line, and sound as one: lock and statement timeouts, cancel, serialization, connection, resource and system states at any depth of `cause`, the wrapping codes, and any `*_TIMEOUT`, `*_BUSY`, `*_RETRYABLE`.
  - Anything unrecognised is already not typed: the gateway wraps it as `SemanticOperationExecutionFailedError` (`semantic-operation-gateway.ts:4391-4398`), which is not on the list.
  - "The operation was refused." is thrown only for an `unsupported` answer, before any door (`sc.ts:4895-4896`).
  - I found no code on the certain side that can arrive with this attempt's commit. Not enumerated: every `ModuleRuntimeInterpreterError` code. The database rule makes that list non-critical.
  - Known and accepted: the stock-document door attests in its own transaction before posting (L3).
- Refused-only dismissal: in the database (`0214:320`), passed by the restart (`sc.ts:3933`), with a control.

F1 (Medium, older than this diff, same harm as R1; fix it with the budget change). The first-step close does not use the attempt rule.
- `sc.ts:4960-4987`: on a resumed session, a typed refusal, or a failure before the door, with no receipt under the first key, erases the journal.
- Failure: step 1 is in flight on server A. The person presses Finish, served by B. B is refused before the door's lock (permission just withdrawn, release changed), or fails before the door. B erases the journal. A's step commits. A's next journal statement is refused; the Task is half done with no journal and no box.
- The lock-timeout form is closed by the allow-list. This is TASKS-SURVIVE-3 code that I accepted there (it is not on main; it ships with this batch); 249D makes it slightly more reachable because the journal now has its first step from Confirm on.
- Fix: do not close on a resumed session; let Dismiss or the sweep resolve it.

## 3. J1-J6

- J1 fixed: `task_journal_write` takes `attempt uuid` and passes it to the five-argument step (`0214:165-167`, `:200`; grant `:202-203`; call `tj.ts:222`, `:245`; snapshot holds the 13-argument signature).
- J2 fixed: the opening sets and sends an attempt (`sc.ts:4718-4725`); the loop sets a new one for every write (`sc.ts:4807-4812`). The only skipped write is step 1 straight after its own opening, in the same request.
- J3 fixed: `journalStatus` maps `refused_reason`, non-text is null (`tj.ts:153-171`); the page tests `!= null` (`sc.ts:3920`, `:3944`); unit test `test/unit/task-journal-refused-missing.test.ts`.
- J4 fixed: `refused` is its own call through the envelope (`tj.ts:399-420`).
- J5 fixed: the pending "done" is written first in the catch (`sc.ts:4939-4950`), `refused` after (`sc.ts:5000-5024`). If that "done" write fails, `refused` answers false and the journal stays unknown.
- J6 fixed: every anchor of the six journal manifests occurs once at this head (checked by script); the snapshot holds `step_attempt`, `task_journal_refused`, the new `write` and `dismiss` signatures.

## 4. "task: confirm": 25 transactions against 21

The arithmetic, from the brief and the record: 29 on the batch base, 25 on 249D. The journal was 2 + 2 per run before (open, a write before and after each step, close) and is runs + 1 now. 29 - 25 = 4 and 25 - 4 = 21 both give three runs for the measured Task (receive lines on a purchase order, one line) and a base flow of exactly 21 with no journal. Inferred, not measured.

The journal's four (one statement each, `tj.ts:219`):
1. Confirm: open + step 1's input (`sc.ts:4720`).
2. Step 1 done + step 2's input (`sc.ts:4809`).
3. Step 2 done + step 3's input (same line).
4. Step 3 done + erase + the page's journal answer (`sc.ts:4921`).

Can these share with each other or go? No.
- 1 to 3 must each commit before a door starts and after the previous door ended. That is the guarantee "the exact input is stored before the step runs".
- 4 must commit after the last door. Left out, the record would show a finished Task as unfinished.
- So with the journal's own files, 21 cannot be met. The floor is base + runs + 1.

The other 21, by kind. The measured Task is `receive_lines_known` (`packages/domain/src/purchasing/workspace.ts:477-520`): create the receipt, create its one line, post the receipt. Counted from the code, not from the meter:

| Run | Live decisions, one transaction each | Door | 
|---|---|---|
| 1 create receipt | 2: boundary (`semantic-operation-gateway.ts:2054`), operation (`:2418`) | 1, plus its read-back |
| 2 create line | 2: the same two | 1, plus its read-back |
| 3 post (receiving capability) | about 6: boundary (`:2054`), the capability's own preparation (`:2266`), operation (`:2418`), read-back query boundary (`:2493`), read-back permission (`:2503`), one per company in scope (`:2514`) | 2: the command read (`receiving-capability-executor.ts:305`) and the posting; plus its read-back |

- Each decision opens its own transaction on this path (`current-policy.ts:270-283`), because the write path runs outside the page's snapshot.
- That is about 10 decision transactions, 4 door transactions, up to 3 read-backs and the result page's 2. It comes to about 19 to 21, which fits the base of 21; I cannot place the last one or two without the meter.
- 249D's own measurements (commit messages): 29 to 25 transactions and 359 to 304 statements at step 2, then 303 and 302 statements. Statements now sit exactly at the ceiling of 302, with no room.

What can safely share, in order of yield:
1. **One live transaction per invocation for its decisions.** `current-policy.ts:270-283` already accepts a held client (`lockedClient`). All decisions of one invocation would be read in one transaction, still live, still outside the page snapshot, still immediately before the door. By the count above that removes 1 on each create and up to 5 on the post: about 7, where 4 are needed. Even grouping only the post's decisions gives 4 or 5. The yield is my count, unproven until metered. No journal guarantee is touched. `page-budgets.ts:12-14` already states this as the target: "one write transaction that re-authorizes". It needs your ruling that S1 ("every decision on Confirm's write path is read live in its own transaction") means live and outside the page snapshot, not one transaction per decision. It is gateway and policy code, not the journal lane's files.
2. **The journal's input write inside that same pre-door transaction.** It commits before the door, so the guarantee holds. It saves up to 3 more, but crosses layers (web journal into the gateway) and roles. Only if 1 is not enough.
3. **The receiving door's command read joined to its posting transaction.** Saves 1 on that step; another owner's file.

What I would not do: send the finishing statement after the response, or skip the journal for this Task. The first leaves the page drawn before the erase and only moves the work off the meter. The second gives up the guarantee.

Plain answer: 21 cannot be met by the journal lane alone without giving up a guarantee; its four statements are the floor. It can be met with every guarantee kept by item 1 (4 needed, about 7 available by my count), which changes how the gateway groups its live decisions and needs your ruling on S1.

## 5. Weakened assertions and controls

- F3. `test/evidence/TASKS-SURVIVE-1.expected-red.json`, control `tasks-survive-step-input-written-first`: all ten kills now declare one shared reason, "Counter sale: take payment: done|never reached the held|Finish did not finish|moved on since this page was drawn", where each had its own ("never reached the held", "never reached its shipment", "This task moved on …"). The control still reds; it no longer says which test dies for which reason. Its mutation also no longer covers step 1, whose input now travels in the opening; that part is enforced by the store instead (`tj.ts:216`). Restore a reason per kill.
- `tasks-survive-today.test.ts`: nothing weakened. Case e now proves the cut opening leaves nothing and builds the no-step journal directly; the hold moved from INSERT to UPDATE for the size measurement; cases k and l are new.
- Kill helpers now end the held statement's backend (`tasks-survive-today.test.ts:674-684`, and in `tasks-refused`). That is needed for the cut to land where the test says, since an autocommit statement survives its client. Case k covers the other outcome. Not a weakening.
- `tasks-survive-staff.test.ts`: the change from my last review stands (refused, Dismiss at once); the running case keeps its proof in today's case h.
- New controls (`BATCH-249D`: 1, `BATCH-249F`: 3) each remove what they claim. The R1 database rule, the allow-list and refused-only each have one.

## Other findings

- F2 (Medium). `journalsCanExist` (`sc.ts:1056-1062`) decides from the current release whether the record page reads journals. The check that blocks a new Task is not gated (`sc.ts:3900-3955`).
  - Failure: someone has an unfinished two-step Task. The owner changes that Task to one step, and the page has no other multi-step Task. The box, with Finish and Dismiss, disappears. Starting the Task still answers "Finish it or dismiss it from the record page first". Nobody can clear it.
  - It needs a design change between releases; on an unchanged design the gate is exact (per-row runs come only from `action.rows`, `sc.ts:4068`).
  - Fix: read journals on the record page whenever the start check would block (or let the start check's read feed the box).
- F4 (Low). When the finishing statement fails or its answer is lost, every step is done but the person reads "This task moved on … Nothing more was done here" (`sc.ts:4951-4958`). Safe, misleading. Show the outcome page with a note, since all steps were verified in this request.
- F5 (Low). `sc.ts:4710-4716` swallows a failed binding of step 1's input at Confirm and relies on the loop failing the same way. If it ever did not, a multi-step Task would run with no journal. Rethrow there.
- F6, for the record. It says a terminated database backend crashes the ERP process through an unhandled client error, older than this batch and filed. That is an availability defect on any database restart; it should have an owner before a tenant.
- The boundary statement runs with no statement or lock timeout. Its only row lock is the journal's own row, held briefly by other journal calls. Acceptable.

## What the record must still say

- The page-budget result and the path chosen for question 4.
- The changed behaviour when Confirm's journal statement commits but its answer is lost (blocks until Finish or Dismiss).
- The widened "done" window and that Dismiss says "unknown" for a booking step in it.
- Proofs with counts, each control run red, the browser suites, both specs unchanged.
- F1 and F2 as owed, or fixed.

## Not checked

- Nothing was run; the 25 and 21 are the lane's numbers and my arithmetic.
- The exact list of the base flow's 21 transactions.
- `tasks-refused.test.ts` rulings 1 to 5 beyond what I read last round (against `4e17ca6fd` no assertion line of that file was removed, only an import); the two new unit tests beyond their names.
- The branch moved to `ad399abe0` while I read; nothing after `2dd525bd8` is reviewed here.
- Every refusal code of the interpreter against the allow-list.
- `platform.viewer_display_name()` inside the definer call.
- The browser suites, and anything in the batch outside this diff.
