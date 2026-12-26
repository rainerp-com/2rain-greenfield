Verdict: ACCEPT
4ea77774b53ecf804133bac4fb66411840c64dbe

Second read: `git diff 1b506708a4 4ea77774b5` and the record. By reading only; no test was run. B1 of the first read (below) is cured, and nothing blocks.

- A slip discarded by hand: `readMade` now also counts as over the stages that the type's own call-offs in the design lead to (`calledOffBy`, press-taken-back.ts). For a slip that is Discard alone: the line-stock check (`lineStock.handMove`, line-stock.ts:1643-1666) refuses any other action of a person on it, so a slip that waits or was taken is never over. For every other type these stages were called off by the design already. No name or label is read.
- A follower cancelled by hand: `namedBy` leaves out all that the press made with its lines, standing or not, and 0327 leaves out a raised record only when its own `created` row carries this press's transaction. A record that another press made still stops the undo, dropped or not.
- In use: standing records and all their lines are asked exactly as before (moved, changed, clocked, stock, booked, billed and the rest). Only what the press itself made is no longer held against its own source.
- Customize: an action that also holds stock (`placeMoves`, `approvedMoves`) is refused in words and is not in the list. An action that lets a hold go still refuses at the press, as "did more than make records".
- Page and locks: both go through the same `find` and `told`, so the answer is the same and the plan is still compared with what was read.
- Tests: the new R3 case fails without the cure (the preview would be a refusal), and covers the stage going back, a new start, and "nothing still stands" after all is called off by hand. The R2 case and its new control `undo-other-press-counts` hold the other side. The unit test has the same action with and without a hold.
- Nothing else changed: the snapshot is the one function, the rest is tests and counts.

Filed: a record cancelled by hand and brought back in the moment between the second read and the commit stays standing, as if it were brought back just after. The join notes and the other filed points of the first read still hold; the restated `press_touched` is the text to carry when 0327 is renumbered.

---

# First read (04deecccb2, kept as it was; its verdict was REVISE)

Verdict: REVISE
04deecccb29d612b4e0b3c72d7b4eb4ce9d84329

Code review of origin/packet/START-UNDO-1 against 610cd3762. By reading only; no test was run. The branch has since gained 1b506708a4 (one expected-red message in test/evidence/X5-DOCGEN-1.expected-red.json); that commit changes no code and nothing below.

One blocking point, with a small cure. No way was found in which the undo calls off something that is in use, crosses a company, or tells of a record a person may not see: the fault below refuses too much, never too little.

## Blocking

### B1. A record called off by hand can stop the undo of all the others

The packet decides (START-UNDO-1.md:33) "One of the records called off by hand before: said in the list, the others are taken back". That holds for independent jobs (tested, start-undo.test.ts "one called off by hand is said"). It fails for the slips and followers of a start, in two ways.

a. A slip discarded by hand counts as still standing.
- Where: packages/postgres-provider/src/press-taken-back.ts:221 takes `over` from `overStates` only. The slip's Discard is declared without `cancels`, and its stage without a role (packages/customization/src/apply/line-stock.ts:1497, 1501), so `isCalledOff` is false. `callOffs` in press-undo.ts:81 knows this and treats slips apart; `readMade` does not.
- Scenario: Start makes two jobs and a slip that waits. Somebody discards the slip on its own page. The undo is refused: the slip "was moved on since". Nothing the person can do brings the undo back. For the same reason a second undo of a start that made a slip gives that sentence instead of "nothing still stands".
- Cure: also count as over the stages that the type's own `callOffOperationIds` lead to (`target.made`), in `readMade` or right after it.

b. A follower called off by hand still blocks the record it was made from.
- Where: press-taken-back.ts:389 and 418 pass only the standing records and their lines, so `namedBy` (line 309) leaves out only those. The called-off one is not archived and still links to its source. db/migrations/0327_press_undo.sql:167-169 does the same: `made` leaves out only targets that are among the asked records.
- Scenario: a start makes a Delivery and the Check that follows it. The Check is cancelled by hand. The undo is refused: the Delivery "is named by Check" and "had a record made from it", although both records are the press's own.
- Cure: leave out every record the press made and its lines, standing or over, in both places. In the SQL, leave out a target whose `created` occurrence has the press's `writer_xid`. Records made by any other press must still count.

Test for both: start a hire, discard the slip and cancel the check by hand, then undo; the rest is called off, the list says "is called off already" for the two, and the stage goes back. A check made by another press must still refuse.

## The five design points: all cured in the code

1. Which press: an action is found by its own stored move, a button by its once-store rows, a button per linked record by the records that link here. A press inside another action is refused (press-taken-back.ts:513-517).
2. All the press did: `press_made` reads what was made, moved and documented in the same transaction. Anything but creations and the record's own move is `also` and refuses. The way back is compared with the stored stages.
3. What happened since: `press_touched` asks time, work, bookings, holds, custody, stock, cost, books, bills and drafts, signatures, papers, messages, customer links, approvals and other systems, for each record and all its lines, removed ones too. An architecture test walks every platform table that names a record. That test does not see ledger_dimension_sets (the record stands inside a json member), but a journal, bill or rule that carries such a mark is a record that links to it, which `namedBy` finds; stock carries it in a column that is asked.
4. Locks: stock identities, idempotency, fence, once-store keys, allocations, company, then rows for update. The plan is read again under them and compared with what was read. Two people at once and a retry are right.
5. What is told: neutral sentences; a kind of thing is named only to a person with its read.

## The other questions

- Rights: the undo needs the right of the press; each call-off goes through its ordinary door with its own right, asked before a word is said. The yes needs the digest of the shown list, so the API, the assistant and automations are refused in words; it cannot be a step.
- Coming back: holds and numbers are let go by the ordinary Discard; the once-store is released, so start can be pressed again without duplicates.
- Migration 0327: both closed-part functions equal 0325's texts, on the base and on 2b9e9fda4, plus the new row and term only. Fixed search_path, nothing for PUBLIC, execute for the runtime role only, trusted tenant and environment, company asked.
- Older designs without the button bind to the same; the new reader rung is asked only when declared; closed in the real sign-in in three places. No industry word; nothing guessed from a name or stage.
- Tests cover the main claims. Missing: the test under B1.

## Filed (no round)

- Worth doing with B1: an action that makes records and also holds stock for the record's own lines (`lineStock.host.hold.placeMoves`) creates Reservation records in the press (line-stock-hold.ts:772). They count as standing records with no call-off, so the undo always refuses, while Customize offers the button (`madeBySteps`, press-undo.ts:98, does not look at holds). Refuse it in Customize in words, or let the way back release them.
- A way back that itself releases holds takes stock identities after the rows (module-runtime-interpreter.ts:2468-2482 lists only the made records). At worst a deadlock and a retry; no wrong stock.
- Lines a press puts on the pressed record itself are dropped from the list without a word (press-taken-back.ts:499). No step can make one today; see LOST-UNIT-2 below.
- A record outside the press that is called off but not archived still blocks when it names a made one. Safe.
- If all phases move to another quote, the undo stands on that quote. Acceptable.

## At the join

Run and keep green: start-undo, start-undo-people, start-undo-stock, start-undo-clicks; unit press-undo; architecture press-undo-tables, staff-review-kinds, merge-points-at; record-follows, per-linked, line-stock, hold and waiting-stock files; the six controls of START-UNDO-1; schema snapshot; regen-shared --check.

- BATCH-275 (read at 9fe0a63073; now 8afc9b37fd, which only adds a test commit): it holds 0327 to 0333, so this migration is renumbered after 0333. Restate both closed-part functions from 0332_linked_facts_closed.sql, not from 0325, plus the takeBack row and term; otherwise parts it closes open again. Surface readers 240-242 and operation readers 240-244 are taken: move the rung above them. `open_item_freed_lines` needs an answer in press-undo-tables. Look again at `withFollowers`, `sourcesOf` and `press_made` for buttons with marks (RECORDS-APART).
- LOST-UNIT-2 (d1338cc3d2): its 0327 restates staff_member_closed_part; keep the rows of both. New step kinds must stay refused by `madeBySteps`. Its `addLine` can put a line on the pressed record: treat that as `more` and refuse, or undo and a new start give the line twice. Moves with `asks` or `right` must not count as plain.
- EXCHANGE-ASKS-1 (4389e6bd42): its 0328 restates both functions; keep the rows of both. A call-off that asks for a value must not count as plain.

---

# Design read (kept as it was)

Verdict: REVISE
22208232fcb86882a59a50994741482e9d8338b9

Design read against 610cd3762. Reading only, nothing was run. The shape is right: no new list, no new kind of change, one commit through the ordinary doors, no new right. Five points change behaviour or safety; each has a small cure in `press_made`, `press_touched` or the order of work. No second design read: put the cures in the record and go on; the code review checks them.

## Blocking
1. **The press can be missed, or taken for a larger one.**
   a. `docgen_raised_records` does not always name the pressed record. "One for each linked record" stores the LINKED record as source (`docgen-per-linked.ts:160-175`), and a `makeRecord` step may act on a linked record (`step-catalog.ts`, `on: 'ownOrLinked'`). "The last one of that button on this record", asked by source, then finds nothing, or finds on a section a press that was made on the quote.
   b. A button also runs as a step of an action (`semantic-operation-gateway.ts:4815-4870`, action first at 4939) and as a follower of somebody's edit (`record-follows-press.ts:366`), all in one transaction. The stored row then names the button, but `writer_xid` names the whole larger press. An undo set up for the button would take back what the other steps made and leave the action's stage where it is.
   Cure: an action is found by its own `transitioned` occurrence on the pressed record; a button by its rows; a per-linked button through the linked record's link to this one, and all records of the press key must still lead to this record. A group in which `pressOperationId` is not the outermost operation is not this button's press: say so in words and undo nothing.
2. **What else the press did is judged from today's design, not from what is stored.** Customize refuses other steps, but the press may be older than the undo or than a change of the action. Occurrences hold only creations and moves (0070, 0075), so a `setField` step, a follower that was re-dated, and shared-type records (`recordCreations` returns early without a company) are not in them. `makeSlip` also discards older waiting slips (`line-stock-draft.ts:536-595`); no call-off brings those back.
   Cure: `press_made` also reads the change documents of the same `writer_xid` (0098 stores it). Anything other than the creations, and at most one move of the pressed record by `pressOperationId`, refuses the whole in words: an update or move of another record, a posting, booking, clock, or a record of another company or of no company. Never filter it out silently.
   The pressed record must still stand in the `to_state` of that move, and the way back must be a plain action from there to its `from_state`, without steps and without approval. The same holds for each call-off.
3. **"Untouched" misses facts that stand on a record.** The list in the record does not cover:
   - a DRAFT bill: `open_item_supplied_lines.sources` (jsonb, `issued_at` null, `released_at` null; written by `docgen-bill.ts:2296-2304`). No link and no posting names the job, and the guard on a cancel asks only for issued ones (`docgen-invoiced-guard.ts:157`), so a draft for 1,500.00 would survive its cancelled job. The brief asks for exactly this ("no bill or draft");
   - billing: `billing_charge_sets.service_record`, `billing_service_coverage.service_record`;
   - who has what: `record_holds`, both sides, open rows (0264, 0269); `custody_positions`, `custody_events`;
   - links opened for customers and their answers: `contact_grants`, `contact_enrollments`, `contact_decisions`; `signature_obligations`;
   - files as well as papers (`document_versions`); notes (`communication_threads`, `communication_record_links`); queued emails (`document_emails`);
   - waiting approvals (`record_move_approvals`); `cost_plans`; `progress_allocations`; `line_fill_claims`; `connection_links`; stock and costs that name it as cost object (`inventory_movement_facts.cost_object_record_id`).
   Most of these may also stand on a LINE (clock, booking, bill share, reservation). Cure: ask every question for the record and all its lines, archived ones too; a line that another transaction added, changed or removed is a change of its record. "Changed since" = a change document or occurrence with another `writer_xid`, not `revision > 1`: a follower dated in the press has 2, and a stored total moves no revision (ADR-0094). One test walks every table with a record column and fails on one that has no answer, as `staff-review-kinds` does for fields.
4. **Order of the work and of the locks.** `lockFollows` takes the keys of the pressed record and of followers' sources only (`record-follows-host.ts`), and a part inside a larger commit is refused as soon as a follower would change (`record-follows-press.ts:516-528`). Calling off a job before its visit therefore refuses every such undo.
   Cure: the button key (`docgen_lock_source`) of the pressed and of EVERY made record, then `lock_record_allocations` of each made record, the company, then all rows FOR UPDATE at once in the one order (`lockStepRecords`); only then, in a new statement, `press_made` and `press_touched`, compared with what the person read. Then call off the deepest first (followers before what they follow), the pressed record last. The other side does take these rows: clock, work log, note, file, customer link, bill and link writers hold the record FOR SHARE, booking FOR UPDATE, so nothing slips in once they are held. The key is needed for a button without a link back, which takes no row.
5. **What the refusal tells.** Naming a record and naming what stands on it are two rights. Someone may see the job but not its clocks, costs, messages, bills or bookings.
   Cure: each kind of fact is named only to a person who may read that kind on that record; otherwise the one neutral sentence. The sentence is the same whether the hidden record is untouched, touched or already called off, and carries no count. The history line keeps the records it took back as IDs and shows a name only to a reader who may open it.

## Answers to the six questions
1 Not yet: points 1 and 2. Other companies, imports and other presses stay out once those rules hold: an import cannot press a button, and followers that change something are refused outside the page. 2 Point 3. 3 Yes, the record's row, with the order of point 4. 4 Yes for room: 0308 frees the row when every action into the stage is marked as cancelling, and Customize must ask exactly that rule; the stage back is point 2. 5 Point 5. 6 Yes: 0325 has the last text of both functions (0326 does not restate them), one row more closes more and opens nothing.

## Filed
- `STAFF_PARTS_CLOSED` and `onNoForm` in `staff-review-kinds.ts:214,326-335` hold the same list and are missing from the files that change; `declareDocumentGeneration` itself stays closed too.
- A `cost_plans` row kept by the pressed record's own move is immutable; after undo and a new press the first plan stays the baseline. Say it in the record.
- `trust_business_change_documents` has no index on `writer_xid`: reach it through `record_creation_batches`, or by record.
- Match the `request_id`s of the batches as well as `writer_xid`, in case a restored database counts its transactions anew.
- 0327 and both closed-part functions may be restated by a sister lane: join the rows.
