Verdict: REVISE
7b0ac6104072a9d543952f5205f87cd6474f3596

Scope: the packet's own changes, compared with a trial merge of its bases (THREE-IN-ONE-1 2c352ce08 and BOOKING-EDGES-1 14aaa8c40). While I read, the branch moved to 97a0426b8, a merge of BOOKING-EDGES-1 5ba039185 (its round 2). That merge is not reviewed here. The files of both defects below are unchanged by it, except `semantic-operation-gateway.ts`, where the lines cited did not change.
How: by reading, plus small scripts in my own folder that run the packet's pure composer and compiler. No database, no browser. "Ran" marks what a script showed; everything else is read.

## Blocking

B1. A record can be approved and then changed, without a new decision, if the owner opens the stage first and adds the approval second. (Ran)
- Where: `packages/customization/src/apply/lifecycle.ts`, `editableStages`. It refuses `editableIn` when a move already needs approval ("An edit in a later stage would change what was settled"). Nothing looks again when the approval comes later: not `apply/approval.ts` `requireApproval`, not the compiler.
- Shown: type "Quotes" with lines, Draft > Agreed > Done. `editableIn: ['Agreed']`, then `requireApproval` on "Agree": applied, and the release compiles. The update is allowed in Draft and Agreed, and "Agree" carries its approval. The other order is refused with the sentence above.
- Scenario: a quote with one line of 100 is approved and moves to Agreed. Anyone who may edit quotes sets the line to 1,000 or adds lines. The approval still stands and nobody is told.
- The record's decision that `editableIn` is refused for a type with approvals is true in one order only. This is the kind of defect BOOKING-EDGES-1 had as B1 in round 1.
- Signed moves and customer decisions are safe in both orders: `packages/compiler/src/documents.ts` refuses them. Posted values are protected when written.
- Fix: one rule in the compiler, beside the signed one: a stage that a move with approval reaches, or that comes after it, may not be open for editing. Refuse in `requireApproval` too, with the same words, so the owner hears it while drafting.
- Test: both orders refused; a control that removes the compiler rule.

B2. The assistant: Return is refused with an untrue reason, and its plan never says that a second record is opened. (Read, not run)
- Where: `packages/runtime/src/semantic-operation-gateway.ts` `#firstMove` (2619) passes the caller's channel to `#reviewMove`, which admits only a person on the page (`LINKED_STEP_REVIEW_CHANNELS`). `packages/runtime/src/opened-record-run.ts:114` turns that refusal into "You need permission to make its first move". `packages/operations-agent/src/session.ts:1892` stops a step that has a linked step itself, but nothing in that package reads `opens`.
- Scenario 1, this packet's own design: the first move of a Unit check ("Start check") is a linked step. A person with every right asks the assistant to return the unit, reads the plan and says yes. It is always refused, with "You need permission to make its first move." That is false, and an owner would answer it by giving out more rights. "Not usable" does the same. A workflow that makes such a move reads the same words. Nothing is half done.
- Scenario 2: where the first move is an ordinary one, or none is named, it goes through. The person confirmed a return and also got a second record, with its lines, that the plan did not name. The page does say it. The record lists this as left; for BOOKING-EDGES-1 (round 1, B4) the same silence in the assistant's plan was treated as blocking.
- Fix: say the opened record in the plan with the sentence the page uses; when a first move has a linked step, stop while planning with "A person confirms it on the record's page"; keep the permission sentence for a missing permission.
- Test: the assistant plans Return in the returned-unit company (stopped, true words), and in a design with an ordinary first move (the plan names the record).

## BOOKING-EDGES-1 round 2, what reaches this packet
- Its defect A (a return between two stopped stages is not seen as giving back) sits in `record-hold.ts` and `record-holds.ts`, which this packet uses to hold the unit. This packet's own design is not hit: the unit has one stopped stage. An owner who adds a second one is. The fix must be in the joined tip.
- After that merge all seven controls of this packet still find their line once (counted at 97a0426b8). They must be run red again, `gt-repair-lets-go-for-another` first: `record-holds.ts` changed around it.

## What held up
- One transaction: the step, the stock posting, the new record, its lines and its first move are written in one host transaction. Every refusal rolls all of it back. A deadlock repeats the whole once, under the same identity. The same request again returns the stored answer, and the opened record's key comes from the step's key, so there is no second check. A new request after the return is refused by the booking's own state.
- Rights: each part goes through the ordinary gateway as the person, with their right to create, add lines and move, in the record's own company. The step cannot write what they could not write.
- `linesIn`, `partsTaken` and `clocksStopped` are decided by the state writer in SQL under the record's lock, on every route. Line changes and part takes lock the same header, so a line failed or a part asked for at the same moment waits or is seen.
- The conditions stand on every move into the stage, including "Finish and clear the note".
- By hand, "Back in service" and "Release with a note" are both refused while a check or a repair holds the unit (ran `holdersOfMove` on the compiled catalog). Archiving a check or a repair leaves the unit in its stopped stage. No swap can be reached from Customize.
- Migration 0238 is 0237's body plus one count, limited to tenant, environment and company (compared line by line). Name, arguments and grants are the same.
- The lent connection: a nested BEGIN, COMMIT or ROLLBACK becomes a savepoint, and tenant and staff settings are kept.
- Older programs refuse the new shapes through reader rungs 148 and 149.
- No industry word decides anything in runtime code. They appear only in one example for the drafter and in two comments.

## Not blocking
- Sale while the unit is in check or repair: once returned it is no longer booked, so its stock can be shipped as an ordinary sale. BOOKED-STOCK-1 does not stop it either: it holds only units that are out or booked. Not listed. List it as a limit, and ask the owner whether a stopped unit should keep its stock.
- The `partsTaken` refusal names product and quantity without asking whether the person may read those lines; the `linesIn` one does ask (`move-conditions.ts`).
- `planOpenedRecord` reads the checklist of the unit's kind as the system. A person who may create checks but not read the kind sees its questions copied. Say so in the owner's sentence.
- While "Unit in repair" is open for editing, the job's "Fleet unit" link can be changed too. The first unit then stays stopped with nobody holding it, and is freed by hand. The record lists only the archived finding.
- A missing right to create the check is recorded as a failed step, not as a denial.
- A check without lines can never be "Ready". The way out is "Not usable"; the refusal could say so.
- `returned-unit-repair` ran 198 and 207 s against the brief's limit of 200.
- Listed leftovers: none blocks except the assistant's plan (B2).

## Controls
- The seven are genuine by reading: each removes the protection it names, and its text occurs once. The two re-pointed at 0238 and `hs2-wait-for-itself` also occur once.
- Missing: B1 and B2; a refused check while the unit is real stock (the rules test uses units without stock, so rollback of a stock posting on the lent connection is not proven); a person without the right to create the check; a line failed or a part asked for at the same moment as the release.

## Join notes
- BATCH-256 (d8c936bb3) uses migrations to 0242. BOOKING-EDGES-1's 0237 becomes 0243 and this packet's 0238 becomes 0244, in that order. RETURN-PART-2 (0237, 0238) and LOT-SERIAL-2 (0237) need numbers as well.
- `booking_move_open` is restated only by BOOKING-EDGES-1 and this packet. BATCH-256, BOOKED-STAGES-1, LOT-SERIAL-2 and RETURN-PART-2 still have 0205 only. BOOKING-EDGES-1's body did not change in round 2. The later file must carry `clocks`. Controls and comments that name 0237 or 0238 move along.
- Readers: 256 has used 147 to 152. Four move above them, BOOKING-EDGES-1's two first: BOOKING_PERIOD and MOVE_CONDITION, then OPENED_RECORD and OWN_WORK_CONDITION. The constants sit in different files, so git keeps the old numbers without a conflict.
- Shards 231 to 233 are taken in 256; new ones start at 252.
- Text conflicts with 256 in code: `record-writer-transaction.ts`, `billing-quote.ts`, `surface-composition.ts`, `link-set-dependents.ts`. The last three are additions on both sides. The rest are tests, helpers and lists.
- `record-writer-transaction.ts` needs thought. 256 gives every held writer an `attempt` (mode, id, `whole`); this packet moved that block into `hostWrites`, which `writeTogether` calls with no attempt. Pass the attempt through for the old path or `whole` is lost, and make it optional for `writeTogether`, so `recordWriterAttempt` answers nothing there. 256's `commitConfirmedSteps` (several confirmed steps, all or none) already holds a writer, so an opening step inside it would meet "Nested record writer transaction". Decide it (join the open transaction, or refuse while planning) and test it.
- BOOKED-STAGES-1: conflicts in `compiler.ts`, `render.ts`, `booked-record-draft.ts`, `document-posting-engines.ts` and three web files. The rename itself merges cleanly. A silent one: `settleEditLimits` skips a type with lines because it "is edited in its first stage only, lines included". `editableIn` makes that untrue, so a stage opened here and locked there would stay open. Refuse one against the other, in both orders, with a test.
- LOT-SERIAL-2 and RETURN-PART-2: conflict in `line-stock-draft.ts` (this packet moved one read into `readTakePosition`; keep their added columns in it). LOT-SERIAL-2 also in `app-server.ts`, `surface-runtime.ts` and `ai-draft-kinds.ts`.
- COST-MANY-1: nothing here changes for it; the unit collects cost through the repair's Fleet unit link.
- Tests the join needs: a return on a record with several units (one check, for which unit?); a tracked unit returned with a check; a part take and a part return on an open repair; a refused check with BOOKED-STOCK-1's commit check active; `three-in-one-one-unit`.

## Not verified
Nothing was run on PostgreSQL or in a browser. The record's test counts, the controls' red runs and the timings are taken from the record. The Customize forms and the drafter's parity were only skimmed. The merge 97a0426b8 was looked at only for the points named above.
