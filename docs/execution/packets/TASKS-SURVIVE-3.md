# TASKS-SURVIVE-3 — the two halves of "nothing is lost by a restart", for a signed-in person

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/arpabove/arp/actions/runs/50639313586
Critical: money-posting Tasks, confirmation authority, migrations `0213_confirmation_grants.sql` (TS-2) and `0214_task_journal.sql` (TS-1, widened here; provisional numbers) · Branch `packet/TASKS-SURVIVE-3` = TS-1 tip + TS-2 `5e54921f2` + TS-1 `f502aa88f`.

## Start (what existed, what was missing, the slice)
- Existed: TS-1's Task journal (`0204_task_journal`, demo root only, `sc.ts` journal branches) and TS-2's stored confirmation pages (`0213_confirmation_grants`, `STAFF_CONFIRMATION_GRANTS`, sweep only in the demo scheduler).
- Missing (review 1 B1-B4, M1-M6; review 2 items 1-6): a refused Task left a journal for ever; no staff wiring; Finish would fail for every staff session; hard-delete gate red; Finish rebound newer record values; no Dismiss; no sweep in a staff deployment; S0 wording.
- Built: the generic journal for any owner-built Task with two or more steps (no industry code, no new change kind, no new AI exception, no grant widened). Left as follow-ups: below.

## A. Merge
Task journal renumbered `0205`; one set of `ALTER ROLE ... log_parameter_max_length` lines (in 0204; TS-1's control `tasks-survive-runtime-login-logs-no-parameters` now targets that line). Both hard-delete exemptions as narrow as before, each tied to its file name and exact statement (`architecture-boundaries.ts`), with a new fixture test. Table count 304+4 (`task_journals`, `task_journal_steps`, `confirmation_grants`, new `task_journal_dismissals`).

## B. Blockers
- B1. Doors (read of every executor a Task step reaches through `operationGateway.invoke`): generic create/update/archive/transition/set-link and line fill (`module-runtime-interpreter.ts:2069`, `postgres-trust-service.ts:224-353`), linked-step moves (parent receipt, same txn), time clock (`0133:177`), work log (`0134:147`), inventory posting / stock document / stock count / shipment (`inventory-posting-service.ts:1455-2396`), open items issue/apply/unapply/receive payment (`open-item-capability-executor.ts:840`), settlement, ledger/journal, docgen invoice/bill, billing, receiving order, custody: receipt under the step's own key, same transaction. Not so: booking (a replay by source key writes no receipt for the new key; a refusal still commits holds), approval submit (no receipt; never journaled), hosted card (not a Task door). The frame stores `receipted[run]`; only there is "no receipt" read as "nothing happened". A first-step refusal closes the journal only when this request never reached the door (and no earlier process may have), or the door gave a typed refusal, is receipted and no receipt exists; anything else stays unknown. No new Task while a started journal exists for that record and action (page and `task_journal_open` both refuse); the page offers Finish/Dismiss.
- B2. `taskJournal: createTaskJournal(pool)` (and the viewer, for the starter's name) in `pilot-composition-root.ts`.
- B3. `claim` runs in its own read-write transaction (`task-journal.ts`).
- B4. Exemptions above; `dependency-boundaries.test.ts` green.

## C. Rulings
- M1. The frame keeps the reviewed record, selections and Task rows; Finish binds from them; a step its door refuses for a changed record says so in plain words (`data-task-changed-refusal`).
- M2. Cookie name = digest of tenant, environment, person, record, action; `__Host-` and always Secure behind the staff ingress (L1).
- M3. Dismiss (starter, or a person for whom an active update of that record type is eligible): review page (done / never / may already be done), then `task_journal_dismiss`: resolves an unknown step by its receipt, writes `task_journal_dismissals` (who, when, labels by outcome, no values), erases the journal. The editor check is in the application under policy; the function trusts the ERP login's flag as it trusts its principal everywhere.
- M4. No STOP: `staff worker` (part of `staff services`) runs both sweeps on `north_star_workflow_worker` (`staff-sweeps.ts`; `STAFF_WORKFLOW_WORKER_DATABASE_URL`, else derived like its other logins). The ERP gets no login. Sweep also erases a journal whose receipted first step has no receipt after 7 days.
- M5. Finish drops the memory session and claims again; a journal-refused step drops it; `uncertainRun` cleared only after the check answers. M6. One-run plans write no journal.

## D. Review 2 "before issue" (setting stays off)
1 sweep in staff: M4 test. 2 passkey session, stored page across a SIGKILL, idle 30 min, later sign-in, sign-out: staff test. 6 a review that cannot be kept says "Save unavailable" (503) and keeps the typed values (Review again), never "Confirmation required" (ordinary confirm site only). Items 3 (Issue, payment apply/unapply across servers with a new key), 4 (booking door and linked-step move with a stored grant) and 5 (assistant Issue plan in a later staff request): NOT built; owed before `issue`. Two-deploy order and the backups line: `docs/operations/staff-signin.md`.

## Proofs (sandbox PostgreSQL 16, Node 22.22.2)
- `tasks-survive-staff.test.ts` (new, 7 subtests, 8 pass with the parent): owner signed in with a real passkey (Chromium virtual authenticator), a second clerk enrolled and signed in the same way, the staff ERP in two processes of its own behind the HTTPS front. (1) merge confirmed on A, A SIGKILLed after the alias committed and before the journal recorded it; B shows "may already be done", refuses a second Task, refuses the clerk with the owner's cookie and token (no value shown); the owner finishes on B: one alias, archived once, journal gone, cookie cleared. (2) idle 31 min and a signed-out session finish nothing, the journal waits, a new sign-in finishes it. (3) item renamed after Confirm: Finish refuses in plain words (revision 2, not archived); the clerk dismisses it: audit line 1 done / 1 never / 0 unknown, journal erased. (4) a first step refused (permission withdrawn) leaves no journal and no box. (5) stored page reviewed on A, A killed, confirmed on B once; later sign-in, idle and sign-out refuse it. (6) 500 live reviews: "Save unavailable", 503, Review again keeps every field. (7) `staff services` worker sweeps an expired grant and two unstarted journals; keeps a committed, an unknown and a young one; `STAFF_SWEEP` written, no failure.
- `tasks-survive-today.test.ts` 10/10; `confirmation-grant-rows` 6/6, `-stock` 6/6, `-survive` 7/7 (unchanged files, rerun on this head's code).
- Architecture: `dependency-boundaries` (new exemption fixture test) and `expected-red-live-target` green; `staff-services` unit 5/5; typecheck, eslint, prettier on touched files clean; `regen-shared --check` current.
- Controls `test/evidence/TASKS-SURVIVE-3.expected-red.json`, 8 entries, each run with `expected-red.mjs run` and reproduced red, then restored: keys replaced on Finish (3 subtests killed: the alias's own uniqueness refuses the second write, so they die by refusal; TS-1's twin kills by count), only-the-starter dropped (clerk finishes), record status returns the frame (typed value on the page), claim in the read-only snapshot (3 killed: Finish fails for staff), reviewed record not bound (archived at the newer revision), sweep without the receipted check and without the receipt check (each erases a journal it must keep), grant session compare dropped (another sign-in confirms).

## Test it yourself (10 min)
1. With sandbox PostgreSQL (brief's setup): `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/tasks-survive-staff.test.ts` — about 2 minutes, 8 pass.
2. By hand (demo app): open a sales order, start a counter sale, Review, Confirm, and stop the server while it runs; start it again and open the order. You see "Unfinished task", what is done, Finish (for you) and Dismiss. Finish completes it once; a colleague who may edit orders sees "Only <your name> can finish it" and Dismiss, which lists done and never-done steps.

## Decisions (one line each)
- Booking is "unknown" on no receipt (its source-key replay); every other gateway door is receipted.
- Dismiss needs no token: the starter is the signed-in person; an editor is checked under policy.
- The sweep's 7-day rule matches the Task cookie's life.
- Staff root gets the viewer gateway (starter's name), a minimal edit in a shared root.
- Expired-review sentence reworded for 60-minute and session expiry; no new message code (the census needs a browser path per code).

## Not verified
- Items 3-5 above; the other `renderConfirmationGrant` sites (line fill, exact set, payment apply/unapply, board) still let a failed write escape as an error page.
- A Task that binds values from children other than its Task rows (not frozen); Finish after a release change (refused, Dismiss offered).
- Concurrent Finish on two servers; the payment lost-reply case; full CI, shards, Playwright.
