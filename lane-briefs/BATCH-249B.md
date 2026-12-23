You are a BUILD lane for the 2rain greenfield ERP (repo arpabove/arp). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 0 of 2. Remaining gaps: (a) first permission grant is an operator step, (b) designating which accounts are inventory/clearing/cost of sales is an operator step, (c) after independent approval, activation (going live) is done by a publishing service the tests call directly, (d) some payment apply/unapply steps are service-assisted, (e) AI and Customize share one draft/review path for customer refunds only; the supplier variant is half built.
BASE: git fetch origin --tags; create your branch packet/BATCH-249B from origin/packet/BATCH-248B (newest). Lanes BATCH-248B and BATCH-249A are still working: merge the tip of BATCH-248B again before your final push, and BATCH-249A too if its record says BUILT by then. Never rebase, never force-push, never push main, no PR, no workflow dispatch, never enqueue. Never push to another lane's branch.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: the repository moved to https://github.com/arpabove/arp on 2026-12-19. Hosted runners are scarce there today: dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: BATCH-249B. TOPIC: integrate TASKS-SURVIVE-3 (d4574b901, accepted ON CONDITIONS) onto batch 248. Critical (money-posting Tasks, confirmation authority). You are the integrator: renumber migrations (0210 and 0211 or the next free ones), shards and rungs, and regenerate what is generated.
1. P1 and P2 of the review below are conditions, not options. P1: case c posts the taskToken, so that the SQL person check is what answers; the control reds for its declared reason. P2: the box says that the Task is still running and offers no Dismiss while the journal was touched in the last two minutes, and task_journal_dismiss itself refuses (the page is not the guard); a two-session test that a Dismiss during a running Task changes nothing and that the Task then completes; a control.
2. Also now: a refusal test and a control for who may dismiss; mayEditRecord asks for the general edit permission of the record type, not for the first update operation in catalog order; a worker login that cannot connect stops the sweeps with a plain log line, not the whole staff worker.
3. Measure the frame: a real Task with the most rows the form admits, against the 256 KB limit. Over the limit the person must get a plain refusal BEFORE anything is posted, never a Task without its journal. Test it.
4. The ports exactly as listed (pilot-composition-root, composed-application-runtime, request-context, counters by regeneration, the "no worker" notice, reviewChanged after the B1 block).
5. Run all three TASKS-SURVIVE manifests again after the renumber.
Local gates on the pushed SHA: typecheck, lint, ALL of test/architecture, the whole unit suite, `pnpm test:compiler`, `pnpm test:integration`, every PostgreSQL file that the merge touched, expected-red validate, regen-shared --check.
Record docs/execution/packets/BATCH-249B.md: at most 80 lines, Status on line 3, "CI tier: pending full" on line 4; the hand-merged functions; the exact files and controls that are to run on GitHub; what is not proven. STAFF_CONFIRMATION_GRANTS stays off. Push after every step.

===== REVIEW OF TASKS-SURVIVE-3 =====
VERDICT: ACCEPT d4574b901 (on two conditions, both to be met in the port commit: P1 and P2 below; without them it is REVISE)

Independent read-only review of `origin/packet/TASKS-SURVIVE-3` at `d4574b901` (TASKS-SURVIVE-1 `03f3afd7d`/`f502aa88f` + TASKS-SURVIVE-2 `5e54921f2`). Nothing was run: no test, control, migration or container. Everything is by reading `git show` / `git diff`; one trial merge onto `origin/packet/BATCH-248B` (`aa03f67a0`) was computed with `git merge-tree` (no checkout). `sc.ts` is `apps/web/src/surface-composition.ts`; `0205` is `db/migrations/0205_task_journal.sql`.

Short version. B1 to B4 are closed in code. I found no way for a Task step to be written twice. One narrow way remains for a step to be recorded as "never done" when it was done: a person dismisses a Task that is still running (F1). One declared control of TASKS-SURVIVE-1 no longer reds as declared, because this packet changed the cookie name (P1). Both have a fix of a few lines, and both are conditions of this ACCEPT: P1 (the test posts the token, the three manifests are rerun) and P2 (Dismiss refuses a Task touched in the last two minutes, with a test). The rest is owed work, listed at the end.

What lands switched on: the Task journal, Finish and Dismiss have no setting. They are live for every signed-in person the moment this lands. Only stored confirmation pages stay off (`STAFF_CONFIRMATION_GRANTS` unset means accept only: `apps/api/src/staff-main.ts:37-41`, `serving-gateways.ts:187`).

## 1. Are B1-B4 and M1-M6 closed?

| Item | Code | Test (per the record; I read staff tests 3, 4 and 7) | Control |
|---|---|---|---|
| B1 refusal leaves no journal | Yes: `sc.ts` catch block ("TASKS-SURVIVE-3 (B1)"), closes only when this request never reached the door, or a typed refusal on a receipted door with no receipt | Staff test 4: a policy denial at the first step, real session; journal gone, no box, nothing written | None. Nothing reds if the close ran when a step had committed (F3) |
| B1 no second Task while one is started | Yes: page check and `task_journal_open` (`0205:142-145`) | Staff test 1 | None |
| B2 staff wiring | Yes: `pilot-composition-root.ts` (`taskJournal`, `viewer`) | Staff tests, real passkey, two processes | By B3's |
| B3 claim outside the snapshot | Yes: `task-journal.ts` `claim` uses `withTrustedRequestTransaction` | Staff tests 1-3 | `ts3-staff-claim-outside-snapshot`, genuine |
| B4 hard-delete | Yes: three exact statements, tied to the file name | New fixture test | n/a |
| M1 reviewed values | Yes for the record, the selection and the Task's rows (`resumeTask`); other children are read fresh (record says so) | Staff test 3 | `ts3-finish-binds-reviewed-values`, genuine |
| M2 person in cookie name | Yes; `__Host-` and `Secure` behind the staff ingress | Indirect | None (and see P1) |
| M3 Dismiss | Yes (`0205:246-283`, `sc.ts` dismiss stages) | Only the allowed path: an editor dismisses, 1 done / 1 never | None (F2) |
| M4 sweeps in the staff worker | Yes (`staff-sweeps.ts`, `staff-main.ts`) | Staff test 7 | Two sweep controls, genuine |
| M5 journal wins over memory | Yes (Finish drops the memory session; journal refusal drops it; `uncertainRun` cleared after the check) | Not directly | None |
| M6 one-step Tasks unjournaled | Yes (`plan.length > 1`) | Not directly | None |

The eight controls' anchors each occur once in the source and each mutation removes the thing its claim names. Three of them list the same catch-all expected text for three subtests ("aliases|Finish did not finish|…"); that is loose but not false.

## 2. Twice, or "never" when it happened

Twice: no path found. Finish, Retry and a journal reopened after a refusal all reuse the session's keys. A same-key request is serialised and answered from its receipt on the trust path (`postgres-trust-service.ts`), and the SQL doors insert their receipt in the function that writes. A new Task on the same record and action is refused while a started journal exists.

Doors, checked by reading:
- Trust path (`executeIdempotentAcceptedMutation`, receipt and write in one transaction): generic record operations, open items (`open-item-capability-executor.ts:840`), ledger (`:893`), settlement (`:568`), custody, billing, document generation (`docgen-bill.ts:308`, `docgen-collect.ts:378`; the press's receipt is the target create's under the press key), receiving order, stock-count route, line stock draft.
- Own insert under the request key: time clock (`0133:177`), work log (`0134:147`).
- Stock: adjustment, transfer, stock count, goods receipt, shipment and document issue all go through `#post` in `inventory-posting-service.ts` (`:1097-1411`), one transaction opened at `:1455`, with `insertReceipt` under the command's own key at `:2387` just before `COMMIT`. `postDocumentIssue` passes `request.idempotencyKey` (`:1105`). A new key answered from an earlier posting by its source also gets a receipt (`:10156`). So the stock-document, fulfilment and receiving doors are receipted.
- Booking: treated as unknown. The booking executor serves only operations that carry the `booking` catalog property (`booking-capability-executor.ts:246`, factory `:285`), and `writesReceiptWithBusiness` is exactly "does not carry it", so a booking run with no receipt is never read as "nothing happened" by the refusal close, the sweep or Dismiss. That is the conservative side.
- Not opened: hosted card (the record says it is not a Task door); the payables and receivables executors (no receipt or transaction code of their own by grep).

F1 (Medium, owed before the first tenant). "Never" can be wrong, and a running Task can be cut, when someone dismisses during the run.
- The record page shows the "Unfinished task … did not finish" box, with Dismiss, for any journal with steps left (`0205:301`), including one whose process is alive and working.
- `task_journal_dismiss` reads a pending step with no receipt on a receipted door as "never" (`0205:258-267`) and deletes the journal. If that step's write is in flight, it commits afterwards. The starter's process is then refused at its next step and stops, leaving a half-done Task with no journal and an audit line that says "never" for a step that was done.
- It needs a deliberate Dismiss and its confirmation within the seconds a Task runs (longer for a 100-line Task), by the starter in another tab or by an editor.
- Fix (P2, a condition of this ACCEPT), about five lines: `task_journal_dismiss` refuses while `touched_at` is younger than two minutes ("still running, try again shortly"), and the box says "running" instead of "did not finish" for those.

F3 (Low). The first-step close trusts `invokedRun`, which is per request, not per session (`sc.ts`, `let invokedRun`). An unknown error at step 0, then a Retry that fails before the door, closes the journal without a receipt check. I found no realistic pre-door failure on a retry that did not also happen on the first press, so this is theoretical. Fix: keep "reached the door" on the session.

F4 (Low to Medium, owed). A multi-step Task whose first step is a booking that refuses without returning to entry keeps its journal as "unknown". The person must Dismiss it before trying again, it counts toward the 50, and the sweep never takes it. Visible, not silent.

## 3. Who can read, finish or dismiss

- Read typed values and Finish: unchanged from my first review and sound. Tenant, environment and person come from the transaction; the token is needed; a staff journal also needs that person's live session (`0205:110-120`). Proven with a real second signed-in person presenting the owner's cookie and token (staff test 1, control `ts3-staff-only-the-starter`).
- Dismiss needs no token. The starter may; anyone else needs `may_edit = true`, which the application computes (`mayEditRecord`) and the function trusts (`0205:256`).
  - Does trusting the flag widen anything? For a signed-in person: no; the flag never comes from the browser. For someone holding the ERP database login: yes, a little. They can erase any unfinished journal in the tenant by its id (ids come from `task_journal_on_record`, which takes any record id). It returns labels only, never values, and leaves an audit line. That login can already write business records, so I accept it, as the record argues.
  - `mayEditRecord` takes the first active update operation of the record's type in catalog order (`sc.ts`, `.find(...)`). Where a type has a narrow update (notes only) listed first, holding that is enough to dismiss a money Task. Owed: require the type's general edit, or all of them.
- F2 (owed). Dismiss is tested only where it is allowed. No test that a person who may not edit is refused, none that a cut step is listed "done" from its receipt or "unknown" for a booking, and no control on `0205:256`. The brief asked for a control per silent harm; "dismissed by someone who may not" has none.
- Cross-site: Dismiss is the first Task POST that needs neither a token nor a Task cookie, and the Task path checks same-origin only for `requestApproval` (`surface-runtime.ts`, `!sameOrigin`). It is still not forgeable from another site for staff: the session cookie is `SameSite=Lax` (`staff-protocol.ts:113`), which is not sent on a cross-site POST, and the journal id is a random UUID. Add the same-origin check to `dismissConfirm` anyway (one line, owed).
- Disclosure: the dismissal table stores names and step labels, no values, and no function reads it yet.

## 4. The two sweeps

- Grants: `task_journal_sweep` and `confirmation_grant_sweep` are executable by `north_star_workflow_worker` only. The staff web process gets no new login; the worker derives the login from the publishing URL or takes `STAFF_WORKFLOW_WORKER_DATABASE_URL`, and checks it is exactly that login (`staff-sweeps.ts`).
- Can it erase a journal still needed? Not that I can find. It takes: a finished journal; one with no step row after an hour; one with `next_run = 0`, untouched for 7 days, whose first door is receipted and has no receipt under its first key (`0205:316-329`). A journal with a committed step, or a booking first step, is never taken. Both new conditions have a control.
- Notes, none blocking:
  - `openStaffSweeps` runs before the worker's loop and throws if the login cannot connect, so a deployment without that login loses its activation worker at startup, not just the sweeps. Say so in the upgrade note, or open it lazily.
  - A hung sweep query (no timeout) holds the loop before the activation pass; only errors are caught.
  - The receipt lookups compare `idempotency_key::text`, which cannot use an index on the key; fine at today's sizes.
  - The grant sweep returns no count, so `STAFF_SWEEP` reports journals only.

## 5. Hard-delete exemptions

Narrow. `architecture-boundaries.ts` exempts three exact statement texts, only in `NNNN_task_journal.sql` and the schema snapshot, beside TASKS-SURVIVE-2's one for grants. The fixture test shows two other deletes on the same tables are still refused. The file-name patterns have no number in them, so renumbering does not break them.

## 6. Is any test weaker?

Yes, one, as a side effect.

P1 (fix in the port). `tasks-survive-today.test.ts` case c posts Finish as the manager with the starter's cookie and no token field (`:799-804`, unchanged). Since M2 the cookie's name contains the person, so the manager's request never finds that cookie: the SQL principal compare is no longer reached there. The case still passes, but it now proves nothing about that compare. TASKS-SURVIVE-1's control `tasks-survive-only-the-starter` still declares case c as a kill; the runner requires the exact declared set, so that control should now fail its run with only case f dying. The record says TS-3's eight controls were run; it does not say the TS-1 and TS-2 manifests were rerun on the joined code.
CI: `ci.yml:267` runs `check:expected-red`, which only validates the manifests without executing them (`scripts/check-expected-red.sh:37`); real runs are `--run`, on demand in `evidence.yml`. So the batch CI stays green and only a control run shows this.
Fix (a condition of this ACCEPT): in case c post `taskToken` explicitly, as the staff test does; then rerun all three manifests after the renumber (the `file` paths change anyway).

Otherwise nothing is weakened: `tasks-survive-today.test.ts` and the three grant test files are unchanged apart from a quote style; TS-1's status control was re-anchored to the new column list.

One behaviour change with the setting off: the ordinary confirm site's catch now answers "Save unavailable" (503, Review again) for any failure to issue a review, where it answered "Confirmation required" (422) (`surface-runtime.ts`, "review 2 item 6"). With rows off, only a grant-issuing error reaches it. Harmless, but any test that expected the 422 there will red in full CI.

## 7. Safe to land with items 3-5 owed?

Yes. Items 3 (Issue, payment apply and unapply across servers under a new key), 4 (booking door and linked-step move with a stored grant) and 5 (assistant Issue plan in a later request) all concern stored pages, which are issued only under `STAFF_CONFIRMATION_GRANTS=issue`. Unset is accept-only, and no page holds a stored token then. They block switching it on, not landing.
The journal side has no switch and carries F1, F2, F4 and the `mayEditRecord` point as owed work.

## Ports onto origin/packet/BATCH-248B (aa03f67a0)

Trial merge: five conflicts, the rest auto-merged.

- Migration numbers. 248B holds 0204-0209. These become `0210_confirmation_grants.sql` and `0211_task_journal.sql`, grants first (the journal's last comment points at the `ALTER ROLE` lines there). Then change, by hand:
  - the `file` path in all three manifests (`TASKS-SURVIVE-1`, `-2`, `-3`.expected-red.json);
  - the migration numbers in comments (`task-journal.ts`, `0205`'s tail, `PINNED_UNCLASSIFIED` notes, the fixture paths in `dependency-boundaries.test.ts:236,255`).
  - 248B's 0204-0209 do not touch `staff_session_principal`, `staff_observed_time` or the two logins' settings, so B3's fix stands.
- `db/schema.snapshot.json` auto-merges. Do not trust it: regenerate.
- `pilot-composition-root.ts` (conflict; the one git can get silently wrong if a side is taken whole):
  - keep 248B's `composedTaskInputReview(...)` with all five reviews, and add `taskJournal: createTaskJournal(pool)` and `viewer`;
  - keep both imports; keep `viewer` in the `composeServingGateways` destructuring;
  - in the options hunk keep `confirmationGrantRows` only: 248B's side no longer has `draftStaffPreview` / `prepareStaffReview` there, so do not bring them back.
- `composed-application-runtime.ts` (conflict): 248B's `taskInputReview` type and composition, plus `taskJournal`.
- `request-context.ts` (conflict): additions on both sides; keep all.
- Counters: `expectedTableCount` 310 + 4 = 314; `CLASSIFIED` 1441 + 11 = 1452 (let `regen-shared` say); `PINNED_UNCLASSIFIED` is the union; message codes 67 + 1 = 68 (auto-merged, check).
- Staff worker: `staff-main.ts` and `staff-services.ts` auto-merge correctly in the trial (sweeps open after 248B's `listen()`, poll inside the loop, close in `finally`; the new setting sits in the worker's list, so 248B's separate-account check counts it as a worker login). One port by meaning: 248B's "no worker in this composition" notice should also say the retention sweeps do not run.
- `surface-composition.ts` auto-merges: 248B's `reviewChanged` refusal joins the same catch block after this packet's B1 block and reaches the older "returns to entry" close. That is right; just confirm the order after the merge.
- `surface-runtime.ts`, `semantic-operation-gateway.ts`, `app-server.ts`, `staff-browser-fixture.ts`, `staff-signin.md` auto-merge. 248B adds no new place that renders a confirmation grant and no new Task door (its new files are review helpers), so the door list above still holds. Read the merged `staff-signin.md` once for duplicated restart paragraphs.
- P1 and the rerun of the three manifests belong in the same commit.
- P2: F1's two-minute guard in `task_journal_dismiss`, with one test (a Dismiss of a journal touched just now is refused and nothing is erased). Same commit.

## Owed after landing (in order)

1. The box's wording for a running Task ("running", not "did not finish"); P2 covers the harm.
2. F2: Dismiss refusal test and control; receipt-resolved and unknown cases.
3. `mayEditRecord`: which permission counts.
4. F4: booking-first Tasks after a refusal.
5. Review 2 items 3-5, before `issue`.
6. Measure the frame: M1 added the reviewed record and every Task row to it under the same 256 KB limit, and the journal has no switch, so a large multi-row Task that confirmed before may now be refused at Confirm ("too large … fewer lines"). Nothing is lost, but measure a 100-line Task before a tenant uses one.
7. F3, the sweep startup and timeout notes, the same-origin line on Dismiss.

## Not checked

- Nothing was run, including the passkey test, the eight controls and the stale-kill claim in P1 (read from the runner's rule and the test text).
- Two servers finishing at once; the payment lost-reply case (the record lists both too).
- The stock-document, fulfilment and receiving executors' receipt writes; hosted card.
- The 1,087-line staff test beyond its structure, the Dismiss case and the sweep case.
- The merged tree beyond the five conflicts, the worker files and the points above.
