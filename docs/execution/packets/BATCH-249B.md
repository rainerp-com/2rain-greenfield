# BATCH-249B — TASKS-SURVIVE-3 (d4574b901, accepted on conditions) integrated on batch 248

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full

Branch `packet/BATCH-249B` from `origin/packet/BATCH-248B` `3f1ca0002`; TASKS-SURVIVE-3 merged in `f5dc0577a`; 248B (`0e2588a7d`, then `7e8bd9eaf`) and BATCH-249A (`65325f046`, then `ae48c5d8e`, BUILT) merged again before the final push. Critical (money-posting Tasks, Dismiss authority). No new permission or grant; `STAFF_CONFIRMATION_GRANTS` stays off (unset = accept only). Migrations 0210/0211 are TASKS-SURVIVE's, renumbered (provisional).

## Today, missing, slice (≤20 lines)
- **Exists.** TASKS-SURVIVE-1..3: rendered confirmation grants as rows (behind the off setting), the Task journal, Finish and Dismiss (live, no setting), the staff worker's sweeps.
- **Missing (review).** P1 (case c no longer reached the SQL person check), P2 (Dismiss during a running Task could record "never" for a step in flight), the Dismiss refusal test and control, `mayEditRecord` took the first update in catalog order, a sweep login failure stopped the whole worker, the frame never measured.
- **Slice.** The merge with the listed ports, P1, P2, those three fixes, the frame measurement, four controls.
- **Follow-ups (listed, not built).** F3 (`invokedRun` per session), F4 (booking-first Tasks after a refusal), review 2 items 3–5 (before `issue`), same-origin check on `dismissConfirm`, a statement timeout for the sweeps, the form admits 100 lines but about 80 counter-sale lines fit (refused safely at Confirm; a lower per-Task limit or an earlier refusal is a product choice).

## Hand-merged functions and renumbers
- Migrations **0210** `confirmation_grants`, **0211** `task_journal` (grants first; provisional). Manifests' `file` paths by `renumber-migrations`; bare numbers in comments fixed by hand (`task-journal.ts`, `confirmation-grant-store.ts`, `request-context.ts`, `surface-composition.ts`, `0210`/`0211` comments, `PINNED_UNCLASSIFIED` notes, two test headers). No rung taken. Shards: `confirmation-grant-survive` 116 → **161** (116 was 520 s of 480 after the merge); `-stock` 117, `-rows` 135, both `tasks-survive-*` in `postgres-sales`. BATCH-249A's shards 171/172 kept (`package.json`, `reachability-producers.ts`: its side, then regen).
- `pilot-composition-root.ts`: 248B's `composedTaskInputReview(...)` with all five reviews, plus `taskJournal` and `viewer`; both import sets; options keep `confirmationGrantRows` only (no `draftStaffPreview`/`prepareStaffReview`).
- `composed-application-runtime.ts`: 248B's `taskInputReview` type and composition plus `taskJournal`. `request-context.ts`: both sides (`callStaffReviewFunction`, then `issueConfirmationGrantRow`/`readConfirmationGrantRow`).
- Counters: `expectedTableCount` 314; `CLASSIFIED` 1452 after the merge, 1455 at the tip (+2 BATCH-249B SQL controls, +1 BATCH-249A); `PINNED_UNCLASSIFIED` the union (12 GRANT, 2 ALTER ROLE … SET). Schema snapshot regenerated in the sandbox (PostgreSQL 16, 211 migrations).
- `staff-services.ts` `noWorkerNotice` also says the retention sweeps do not run. `surface-composition.ts`: order checked: the B1 close precedes 248B's `reviewChanged` refusal in the same catch block.
- `G12-S4-POSTING-MEMBER` `g12-s4-single-plan` re-anchored to TASKS-SURVIVE-2's indentation (same mutant); it no longer validated after the merge. TASKS-SURVIVE-2's gateway comments reworded ("database", "process" are banned seam words: `semantic-gateways` integration test).
- Pins: `learn-tour` inventory names TASKS-SURVIVE-3's two Dismiss buttons (and batch 248's Withdraw); `compile-perf-combined` and `combined-business-compose` counts follow batch 247's FIXED-ASSETS-WIRING-1 base (fail identically on 248B).
- `staff-signin.md` read once: no duplicated restart paragraph; running Tasks, the general edit, the frame limit and `STAFF_SWEEPS_UNAVAILABLE` added.

## Conditions and owed fixes
- **P1** case c posts `taskToken`; the manager is answered by `task_journal_claim`'s person check ("Task unavailable", HTTP 422).
- **P2** `task_journal_dismiss` raises `taskJournal.running` while `touched_at` is under two minutes old; `task_journal_on_record` returns `running`; the box says "is still running" and offers no Dismiss; the Dismiss stages refuse it in plain words. Case h: two sessions (the starter in another tab, an editor) press Dismiss while the Task waits at its shipment: refused, journal unchanged; the SQL call refuses too; the Task then completes, one sale. Staff test M1 ages `touched_at` (disclosed) before its Dismiss, after asserting the running box.
- **Who may dismiss** case i: with the sales order edit revoked (disclosed), the manager gets no Dismiss and is refused; another person with `may_edit = false` gets NULL from SQL; once an editor, the step cut before the journal recorded it is listed done from its receipt.
- **`mayEditRecord`** needs every active update of the record type (unit file `task-dismiss-edit.test.ts`).
- **Sweeps** `openStaffSweepsOrNone`: a login that cannot be opened writes `STAFF_SWEEPS_UNAVAILABLE` once; the activation loop runs on (unit case).
- **Frame** case j: 50 counter-sale lines with the longest note: 154,578 bytes of 262,144 (3,092 a line, 158 steps), finished once; 100 lines (the form's maximum) refused at Confirm ("too large … fewer lines"), nothing posted, no journal.

## Gates (Node 22.22.2, sandbox PostgreSQL 16)
- Typecheck green (final tip); `pnpm lint` green (`e6dffb379`), ESLint + Prettier clean on touched files; `regen-shared --check` current; `expected-red validate` OK (4575 entries, 406 manifests).
- `test:compiler` 235/235 (+1 skipped); `test:unit:compile-perf` green; `test:unit:walkthroughs` 477/477; `test:integration` 465/465 (+2 skipped) at `1ddb0e434`.
- `test:unit:core` 2702/2708 at `1ddb0e434`: 5 fail identically on `origin/packet/BATCH-248B` (AI coverage rows and FAB-GAPS-3 capability rows for fixed assets, booking.slot v1/v2 chain digests, G16-S2 reader census on `release-verification-service.ts`); 1 (`regen-shared` stale `CLASSIFIED`) fixed after, with the architecture file: 31/31.
- `test/architecture` (all) 388/397 at `1ddb0e434`: 6 sandbox (73–76, 278, 343, 355: no `docker ps`, root), 2 batch 248's (123, 169, as BATCH-249A records), 1 (90, the same `CLASSIFIED`) fixed after.
- PostgreSQL: `tasks-survive-today` 13/13 (a–j, g) at `0281fe5c3`; `tasks-survive-staff` 8/8 (Chromium passkeys); `confirmation-grant-rows` 6/6, `-stock` 6/6, `-survive` 7/7. Schema snapshot regenerated; fresh-tenant replay regenerated identical.
- Controls red and restored (TASKS-SURVIVE manifests rerun after the renumber): BATCH-249B 4/4, TASKS-SURVIVE-1 6/6 (P1: `tasks-survive-only-the-starter` kills c as declared), TASKS-SURVIVE-2 6/6, TASKS-SURVIVE-3 8/8.

## To run on GitHub
Shards **116**, **117**, **135**, **postgres-sales**; `test:compiler`, `test:integration`, `test:architecture`; unit job; files `tasks-survive-today`, `tasks-survive-staff`, `confirmation-grant-{rows,stock,survive}`; controls `BATCH-249B` (4), `TASKS-SURVIVE-1` (6), `TASKS-SURVIVE-2` (6), `TASKS-SURVIVE-3` (8).

## Not proven
- Full CI, hosted shard timings, docker-only architecture tests; review 2 items 3–5 (block `issue`, not landing); two servers finishing at once; the payment lost-reply case.
- A Dismiss racing a step longer than two minutes (one step's write lasting that long) is still possible in principle.
- `G12-S4#g12-s4-single-plan` validates but its run fails: batch 248's UI-GAPS-1 subtest, nested after the killed assertion, never runs under the mutant (same on 248B). Not fixed here.
- Suites were not rerun after the last two merges (248B's reviewer-allowance tests and both records); 248B's `staff-second-approver` change not run here.

## Test it yourself
1. Start a counter sale on an order, stop the server mid-Task, reopen the order within two minutes: the box says "is still running" and has no Dismiss. After two minutes Dismiss appears.
2. As a person who may open the order but not edit it, open another person's unfinished Task: no Dismiss; posting it anyway says only the starter or an editor can.
3. Counter sale on a 100-line order: Confirm says the task is too large; the order is unchanged. 50 lines finish.
4. Start the staff worker with a wrong `STAFF_WORKFLOW_WORKER_DATABASE_URL`: one `STAFF_SWEEPS_UNAVAILABLE` line; approvals still go live.

## Decisions (one line each)
- `mayEditRecord` = every active update of the type (narrower, never wider; the review offered "general edit, or all of them").
- Running Tasks keep Finish (same keys, receipts answer); only Dismiss waits.
- The oversized case is the form's own 100-line maximum, not an injected value (storage caps the note at 1000 characters).
- The frame control runs an over-limit Task without its journal (removing the SQL size check alone posts nothing: another check stops it).
