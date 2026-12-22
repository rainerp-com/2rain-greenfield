# OWNER-REPAIR-1 — An owner alone builds a repair job by clicking and runs it with one invited technician

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51031091816
Branch `packet/OWNER-REPAIR-1` from `origin/main` `817c849c7`. No migration, no permission, no grant, no limit or timeout changed, no workflow dispatched. No §4 Critical path edited; one change touches what a design may be approved as (`matchesLinkedDocument`), so read it.

## Slice
Three boxes and an optional payment on "New record with lines", each an existing change member; "Ask for approval" on a record page's move that needs one; the clock wired; the two page faults fixed. Any owner-built record with lines can use them.

## What was built
1. **New record with lines** gains: *People clock in and out on each record* (`addTimeEntries`, and the time rules once), *Opening a record needs an approval* (`requireApproval`; Take then works only while Open), *Record the cost of taken stock on each record* (`declareJournalCostObject` + `costObjectLink`), and a payment under *Customer invoice* (the members `draftSettlement` drafts, so invoice and payment are one review). The reviewer's replay rebuilds the whole change from the boxes and compares all of it.
2. **Ask for approval**: pressing such a move shows "<move> needs an approval" → *Ask for approval*; "is waiting for approval" while the newest request waits (with *Ask again*, since it may be for an older version); the ordinary confirmation once approved; a declined request and its reason are named; a refused confirmation says there is no approval that can be used, and why that can be. It calls the existing `submit`; who decides is unchanged. Board moves and moves with a linked step still only refuse.
3. The staff ERP passes the existing clock gateway (`pilot-composition-root.ts`, one line).
4. A task made only of clock operations is no longer refused because a section is unread (`taskRunsWithoutSections`); every other task still is, the sales order's *Invoice* included. Task pages fill in the person's name instead of printing `{timeClock.myName}`.
5. The role screen names the record when two permissions share a label ("Open (Jobs)"). Role code edit, display only; IDs and stored labels are unchanged. The role screen reads "Clock in on Jobs"; the stored label stays "Clock in on Jobss", as old designs wrote it.

## The journey's steps (`test/postgres/owner-clicks-repair.test.ts`)
| Step | |
|---|---|
| Customer, contacts, products, warehouse | clicked |
| Job type with lifecycle, approval, parts and labour lines, clocked time, invoice, payment | clicked, one design, approved by the sole owner |
| Supply plan and priced receipt; technician role with 19 named permissions | clicked, three designs |
| Stock accounts chosen by the owner (receive, take) | clicked, after the last design (gap 3) |
| Ten parts received at CAD 2.50 | clicked |
| Invite, link to a contact, give the role | clicked; the Staff ID, record ID and company ID are copied from the pages (gap 9) |
| Technician finds the job in a list | **not possible yet** (gap 1): the owner hands over the job's address |
| Take pressed before the approval | clicked by the owner, refused, nothing moved |
| Technician asks, owner approves, technician opens | clicked |
| Clock in, clock out with a short story (up to 200 characters) | clicked; the story is stored and, since TIME-NOTES-1 joined (BATCH-253), listed with the entry on the record page and in My time |
| Three parts taken, CAD 7.50 on the job and the ledger | the owner prepares the slip, the technician confirms it (review, below) |
| Both lines billed (CAD 165.00), paid, applied | clicked; labour is a typed line amount |
| Two designs for the same job in one review (G02) | **not possible yet**: the signed-in Builder has no form for a set |

Read on pages first: the slip (3, CAD -7.50), the job's margin panel (parts 7.50), invoice and payment previews, 7 on hand, the trial balance. Then in storage: both movements, ledger by role, both documents settled, one closed entry by the technician with the note, four own approvals. Not clicks: home, the invitation link, the Staff and Decisions pages the owner opens to manage the technician, the job address.
Disclosed: the technician's browser connects from a second address through a plain TCP relay, and the listener passes addresses on as the documented ingress setting expects (`STAFF_TRUSTED_INGRESS_ADDRESSES`). From one address the journey needs 32 sign-in requests (counted from its steps); the limit is 30 per 15 minutes (gap 8). Frozen gap list, checked by clicking: G03, G06, G07 and G09 hold as closed; G04 only for owner-built receipts (gap 10); G02 not on this path; G05 not checked. The list file is unchanged: its rows are observed by the demo tests.

## Gaps (exact step, what is seen, missing block)
1. A role is held in one company; items, contacts and locations belong to every company, so every list that shows them answers "Access denied", the job hides its lines **and Take on them is refused to the technician**, and home answers "Company access required". Needs a permission ruling.
2. Confirming a costed take needs seven reads (movements, receipts, orders, bills) or it answers "Access denied"; the page then shows "a record you cannot open" for the item.
3. Closed by STOCK-BOOKS-CARRY-2 in batch 253 (0229, 0230): an unrelated design keeps stock accounting on; only a design that changes how the action works needs the accounts confirmed again, and the refusal now says so.
4. Closed by TIME-NOTES-1 in batch 253 (migration 0228): the Time list now returns the note.
5. Take is offered on a draft job; its refusal does not say the job is not open.
6. The job's margin leaves out its invoice (billed lines carry no link back to the job). 7. Only one record type can collect costs.
8. The 31st sign-in request within 15 minutes answers "Unable to verify this request", with no word about waiting.
9. Linking a person and giving a role take typed IDs; nothing offers people and companies by name.
10. The stock accounts task offers only owner-built actions, not the built-in goods receipt, so supply needs two designs.
11. The asker never approves their own request, so an owner with nobody else cannot open such a job. "Requested by" shows an ID (OWNER-APPROVER-1 shows the name).
12. The boxes are for a new record type; the signed-in Builder cannot add them to an existing one. The role preview says "Another person must approve it" to a sole owner. The AI drafter still cannot draft a whole new record with lines from the signed-in Builder (counted gap; no new exception).

## Controls (`test/evidence/OWNER-REPAIR-1.expected-red.json`, each run red and restored here)
Journey: `repair-click-wrong-amount`, `repair-click-request-beside-browser`, `repair-click-part-cost-not-on-job`, `repair-click-technician-beyond-role`. Unit: `linked-options-replay-compares-whole` (a changed design passing review), `role-words-name-the-record` (a wrong box ticked), `task-with-section-still-refused`; two more under Review round 1. Re-pointed, same mutation, red: BUILDER-DEMAND-ISSUE-1 `combined-plan-issue`.

## Gates (sandbox PostgreSQL 16, Chromium, Node 22.22.2)
- `owner-clicks-repair` 1/1 plain (567 s, two hosting debts only) and green four more times as the restored half of its controls. Same helpers: `owner-clicks-purchase`, `-sale`, `-second-approver` 1/1 each.
- Touched paths: `staff-published-assignment-part-1/-2/-3` 1/1 each, `builder-line-billing` 4/4, `staff-field-preview` 5/5, `time-clock` 24/24, `staff-sole-owner-approval` 2/2.
- Unit core (all three parts) 2886 tests, 2885 green in one run; the other needs a clean tree and is green on the commit. `surface-data-binding` 170/170 (one new: every state of asking), `surface-runtime-contract` 86/86. Architecture files touched: 1 red, `matrix lock and legacy-process waits` (needs real docker; red in earlier lanes too).
- `tsc` (5120 MB) 0 errors; eslint and prettier clean on touched files; `regen-shared --check` current; expected-red validate OK (4802 entries). One control run was lost to memory (three journeys at once on 15 GB; "Page crashed") and rerun green.
- Not verified: full CI, browser spec suites, the whole architecture and compiler suites, unit walkthroughs and compile-perf; PostgreSQL files not named here; the forms at a narrow width. The two pages the technician is refused at the end answer "Company access required" (gap 1), so what the role itself withholds is proven by the job page's missing buttons and its control.

## Review round 1 (`claude/review-OWNER-REPAIR-1`: ACCEPT, no blocking defect; the ruling named N1 to N5 and N8)
- **N1 fixed.** Only a task whose steps are all clock operations goes on while a section is unread. Tested on the sales order's *Invoice* with its lines refused, and on all built-in tasks. **What it costs:** the technician's role cannot read items (gap 1), so the job's lines are unread for them and *Take work lines from stock* now answers "Task unavailable". The journey says so: the owner prepares the slip, the technician still confirms it. Giving it back needs the permission ruling of gap 1.
- **N2, N3 fixed.** The newest open request decides the page; a waiting one offers *Ask again*; the refusal no longer claims the record changed. **N4 fixed:** asking for a version already asked for goes on to the confirmation, which the engine still refuses without an approval.
- **N5 fixed.** The applied words are the old ones again; a "Jobs" chain with the digest recorded at `817c849c7` replays to the same bytes. Only the role screen and the preview correct the plural. **N8 fixed:** the preview says the time rules are for the whole business.
- Also fixed, a few lines each: N6 (the preview says approval does not hold back billing), N9 (a declined request and its reason are shown).
- Listed: N7 lines added after the approval are not approved again. N10 asking answers with a page, so a refresh asks again (nothing is stored twice). N11 "Clock in on Glass". At the join: "Time is not priced or posted" becomes "not posted" with LABOUR-COST-2, and `learn-tour` button counts are recounted.
- Controls: `repair-click-wrong-amount` now changes the product (a bill drafted at a tenth). `repair-click-request-beside-browser` can only test the journey, and its claim says so. New: `unread-lines-task-refused`, `stored-time-entries-same-words`.
- Run again: `owner-clicks-repair` 1/1 plain (572 s); 7 of the 9 controls red and restored (`repair-click-request-beside-browser` and `repair-click-part-cost-not-on-job` were not run again on the changed journey); `surface-data-binding` 170/170, `surface-runtime-contract` 87/87, unit core 2888/2888; architecture files that name the touched pages, with `staff-role-selection`, 95 tests, 1 red (`matrix lock…`, needs real docker, as before); `tsc`, eslint, prettier, `regen-shared --check` clean. Two journey runs went red first: one showed the cost of N1, one was a wrong locator in the new check.

## Test it yourself
1. Install PostgreSQL as the lane brief says, then `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/owner-clicks-repair.test.ts` (about 9 minutes): `ok 1`, and `job on screen` shows the margin row 0.00, 7.50, 0.00, 7.50, -7.50.
2. In the staff ERP as the owner: Locations, a warehouse, More, Customize, *New record with lines*. Name it, add a customer and an item link, a money field, tick *People clock in and out on each record*, Preview; choose *Plan outgoing stock · Take at moving average cost*, Preview; tick the two new boxes, fill in the invoice and the payment, Preview, Save draft, Send for review, approve.
3. Give a colleague a role that may open it. They press Open, *Ask for approval*; press Open again to see *Ask again*; you find it under your account menu, *Record approvals*.

## Decisions
- Boxes on the new-record form, not a new change kind: approval and Take's step must be declared together (a binding cannot be declared again after a lifecycle change). The asker may never approve from this form.
- Edits outside the topic, minimal: role labels (`staff-role-selection.ts`), settlement members reused in `linked-document-draft.ts`, one line in `pilot-composition-root.ts`. `packet/BATCH-251` also edits `staff-field-preview.ts` and `component-registry.ts`, OWNER-APPROVER-1 `surface-runtime.ts` and `surface-composition.ts`: expect small joins.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "OWNER-REPAIR-1", "base": "817c849c77ad828ca59a619a2592d0365a972546", "head": "af1d70005fe9646b27eca3a1fcc28b9626a1a8e7", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/pilot-composition-root.ts", "apps/web/src/app-server.ts", "apps/web/src/component-registry.ts", "apps/web/src/surface-composition.ts", "apps/web/src/surface-runtime.ts", "apps/web/test/surface-runtime-contract.test.ts", "docs/execution/packets/OWNER-REPAIR-1.md", "package.json", "packages/canonical-model/src/record-members.ts", "packages/customization/src/linked-document-draft.ts", "packages/customization/src/staff-role-selection.ts", "packages/customization/src/targets.ts", "packages/customization/src/time-clock.ts", "packages/postgres-provider/src/staff-field-preview.ts", "scripts/run-matrix.sh", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/BUILDER-DEMAND-ISSUE-1.expected-red.json", "test/evidence/OWNER-REPAIR-1.expected-red.json", "test/helpers/owner-clicks-designs.ts", "test/helpers/owner-clicks-repair.ts", "test/helpers/owner-clicks.ts", "test/helpers/reachability-producers.ts", "test/helpers/staff-browser-fixture.ts", "test/helpers/staff-browser-sign-in.ts", "test/helpers/staff-deployed-processes.ts", "test/integration/surface-data-binding.test.ts", "test/postgres/owner-clicks-repair.test.ts", "test/unit/ai-builder-parity.test.ts", "test/unit/learn-tour.test.ts", "test/unit/linked-document-options.test.ts", "test/unit/task-sections.test.ts", "test/unit/time-clock-customize.test.ts"], "symbols": [{"path": "packages/customization/src/linked-document-draft.ts", "name": "recordCostJournal"}, {"path": "packages/customization/src/linked-document-draft.ts", "name": "matchesLinkedDocument"}, {"path": "packages/customization/src/targets.ts", "name": "journalCostObjectTargets"}, {"path": "apps/web/src/surface-composition.ts", "name": "taskUsesSections"}, {"path": "test/helpers/staff-browser-sign-in.ts", "name": "secondComputer"}, {"path": "apps/web/src/surface-composition.ts", "name": "taskRunsWithoutSections"}]}
```
