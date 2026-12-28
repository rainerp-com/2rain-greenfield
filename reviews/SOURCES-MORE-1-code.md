Verdict: REVISE
e8068e42c7a77b87d2917a38c58f3da5a7a3d555

Code read with git only; nothing was run. Range: the lane's own commits after the design (`37c04e979`), found by `git log --no-merges --grep SOURCES-MORE-1`: b63fec580, ae7d22925, fa4723eab, 6f19c413a, c3cfb11bd, 5e0c37387, ebde11d55, 557c2c007, 2ff402361, 9ee4f1504, a10c3b970, 234f76f4a, bb60e5013, 837344929, d38850d84, abb174eda, b367864d5, 607580db4, and the record commits ee99c156c, f35339705, 2217277bc, e8068e42c. The merged SMART-LIST-1, TICK-ACT-1 and batches 280/281 were not reviewed.

The core holds: own records and the company are joined inside the statement, before anything is summed or counted; the answers go through the approval engine under its own lock; no wage, cost or amount is in a column. Both blocking points are the same kind: a request or a plan that somebody saw yesterday is told nowhere once the list exists.

## Blocking

**1. With a list "Approvals", a request on a record every company shares is told to nobody.**
- Where: `apps/web/src/surface-runtime.ts:19999-20007` (`renderListAddress`); `apps/web/src/app-server.ts`, the `recordApprovals` branch; `packages/canonical-model/src/engine-listed-types.ts:35`; `packages/postgres-provider/src/serving-gateways.ts:889-892`.
- Case: the company Halden makes the record type "Tool kit", shared by every company, and lets "Issue" need a yes (Customize allows it; `x30-approval-block.test.ts` has just such a type). It also has "Claims" of one company, and adds the ready list "Approvals". Rosa may approve both. Ben asks to issue kit 7. `listedTypes` leaves a shared type out, so there is no row. The sentence "… more requests wait" counts only `companyId === company`, so it is silent too. "Record approvals" in the account menu sends Rosa to the list with a 303, although the code has just read the whole worklist with Ben's request in it. Before this lane the page showed it with both buttons. Now Rosa finds it only by opening kit 7 by chance.
- Tried to disprove: no other page, card or tab of the lane names it. The record files it ("a request on one is decided on its record"), but nothing tells Rosa that there is one. The design read (point 6) asked to say where such a record is found, and ruling (f) says nobody who approves loses sight of a waiting request.
- The same redirect hides requests of the other companies of somebody who approves in two: the old page had both, the list speaks of one, and nothing says that three wait in the other.
- Cure: do not redirect past what the list cannot tell. Where the worklist holds requests this person may answer and read that are of no company, the address shows them by name (as it does without a list) beside "Open Approvals". Better also: the list says "1 more request waits on a record every company shares", with that link. Name the other companies in which something waits in the same place. Test: a shared type and a company's type, the list made, the approver finds both.

**2. With a list "Automations that wait", some plans are on neither page.**
- Where: `apps/web/src/surface-runtime.ts:18412-18430` (`told`, `onList`), against `packages/postgres-provider/src/automation-read.ts:63` and `packages/runtime/src/workflow-plans.ts:63`.
- The page takes a plan away when its record TYPE is in the design of the list. It never asks whether the list tells THIS person of it.
- Case a: Ben is kept to his own jobs and may answer automations. One wants to make a job with Ben as technician. Today he is told of it (`role-reads-approvals.test.ts`, "a waiting step that makes a record …": `readStep` gives it to him). The list leaves out every plan that makes a record for whoever is kept to their own (`automation-read.ts:63`). The page finds the type in `told`, `valuesHidden` is not set, and drops it too. The automation waits for ever.
- Case b: Mia may release purchase orders but has no right to their list. The plan is on a type we brought, so `workflowStepReadState` answers null (only `custom_` types are asked, in `workflow-worker.ts` too), `valuesHidden` is never set, and the page drops the plan. The list has no part for her. Yesterday she saw it and could answer. The comment above `onList` ("on one they may not open" stays) is true only for types a company made.
- Tried to disprove: "Not everything is shown to you" stands on the list in case b, but says nothing of a plan; in case a not even that stands.
- Cure: ask the source itself. The page leaves out only the run IDs that the list's own read gives this person in the plan's company; everything else stays, as ruling 2 in the record says. In case a the list may also show the plan where `makesOwn` says it will be theirs. Test both cases: each plan is on exactly one of the two.

## New grants, migrations, permissions
- One migration, `0381_engine_rows.sql`. No table, role, permission, account or tax.
- Seven new SECURITY DEFINER functions in `north_star_internal`, EXECUTE to `north_star_module_runtime` alone, revoked from PUBLIC: `time_entries_read`, `time_spans_of`, `open_item_sends_read`, `move_approval_rows`, `move_approval_told`, `workflow_approval_rows`, `workflow_plan_answered`.
- Three replaced, grants kept: `platform.time_entries_for_record`, `platform.open_item_sends_of` (both read through the new ones now), `north_star_internal.move_approval_worklist` (compared with 0300: one condition more, which leaves out only what the old text left out too).
- Reader rung 276 for a button that rests on no operation. Four new catalogue acts: approveRequest, sendBackRequest, approvePlan, sendBackPlan.

## Checked and found right
- Own records: in every source by `typedRecords`, before the day is grouped; a day that is not whole says so; "on no job" is empty then. Sums over all types are kept back without the right to one of them.
- The time of a whole company asks the right of an assistant and of its person.
- A request on an unreadable record: count only, in the list, its file, a card and the assistant. The old form's Decline is refused for it.
- Approve: `decide` asks again for the read, hidden values, amount, linked steps, own request, earlier step, same person; image and release are compared under the record's lock. Two people: the second reads "already has a decision". The same form twice: `did` tells only this person's own answer. A lapsed yes is given again through the worklist.
- Two requests on one record give one tick box; the other keeps its own buttons, so nothing is answered unseen.
- One send stands at a time (0243, 0284), so a paper is never two rows.
- RULE ZERO: the lists are saved data over catalogue entries; hours and approvals are proven on made-up types by clicking. The older tests of the deleted pages ask the lists; the figures of the deleted unit tests of a day are in `time-sources.test.ts`.

## Filed
- **For the orchestrator to decide: the real sign-in.** A ready list needs `conditions`, `listLabel` and `totals` (0379) and its buttons `engineAction`/`tickedRows` (0378, 0380), all closed there. "My time" still stands in the menu of the real sign-in, leads to "add it in Customize", and nobody there can; the shipped start brings no list of time either. So a mechanic has no page of their own hours there until that review. The filter "Issued, not sent" goes the same way unless the start's step is installed. TICK-ACT-1 said this of Reminders in its record; this record does not. Say it, and give the page a true sentence there.
- `time_spans_of` asks no right of its own: whoever runs as the module role gets the clocked spans of any person in any company. Only the reader calls it, with people already told. Let it ask for the Time right on at least one type.
- Time on a record every company shares was on My time and is on no list; the record says so of approvals only.
- A company that had the column "Sent" on its invoice list has to add it again; only the list "Issued papers" is offered.
- `move_approval_rows` works out what waits in all companies before it keeps one, also for the figure on any list; and the sentence of point 1 of the ruling reads every waiting request's record on each page, tab and card. Measure with 500 waiting.
- "How many times sent" counts sends that were taken back as a mistake.

## Not read
The tests line by line (names, and the changed parts of nine files), the 208 changed lines of `ci.yml`, `purchase-approvals.spec.ts` beyond its diff, the 249 lines moved out of `surface-composition.ts`, the wording of Customize and the assistant, `engine-relation-sql.ts` and the rest of the merged lanes, the controls' reds, all measured times.
