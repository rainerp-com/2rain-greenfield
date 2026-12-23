Verdict: REVISE
5ba039185c68e937a0d6372dfa6d6594a47f2875

Round 3. Read: the packet's own commits after 14aaa8c40 (248894a61, 70565930e, 5ba039185); the merge of batch 254 (4e79a28ec) is left out. The lane is still running: its record describes round 1 and there is no last commit "review round 2 done". That alone is no defect. "Ran" means pure functions of this commit, run with node in a folder of my own (the three-in-one company plus a few Customize changes, applied and compiled; the review of a press ran against a stand-in for the database).

Round 2: B (a line's warning) is closed at the cause. A (return through a check) is closed for the design in its example and in the new tests, but the new rule makes a neighbouring ordinary design worse than before (A below) and takes a refusal away (B below).

## Blocking

**A. A return through a check never ends if the record also has a step back: every closed record then holds its unit for ever.** `packages/canonical-model/src/record-hold.ts:100-111` (`ends`, `takes`, `states`), read by `record-holds.ts` `holderTypes`, so by the state writer and by every linked step.
- A step between two stopped stages counts as "ends one hold and begins the next" as soon as ANY later step of the same type takes the unit out of the new stage. An undo is such a step. Then no stage of the record lies outside the hold.
- Ran 1, rental: Start hire (Available > Out), End hire (On hire > Closed, Out > Awaiting check), "Checked" by hand, and one more action "Undo return" (Closed > On hire, Awaiting check > Out). It applies and compiles without a word. Without "Undo return", rentals hold in On hire. With it they hold in On hire AND Closed.
  1. Rental 1 ends. The unit is Awaiting check, the rental is Closed.
  2. "Checked" on the unit: refused by `requireNotHeld`, "... Rental orders Rental 1 still holds it. Finish that first." The rental is finished; it has no action but Undo.
  3. Any later job on that unit, "Return unit to service": `stillHeld` by the closed rental, the unit stays In repair. So is End hire of a rental whose unit was already out when the change went live: the unit stays Out.
- It reaches every Closed rental that links the unit, also one closed by the plain "Close" that never handed it out, and all older ones from the moment the change goes live. What is left: archive every such record, or take the undo step off.
- Ran 2, job: "Return unit to service" sends the unit to a check, and "Check failed again" (Closed > Unit in repair, Awaiting check > In repair) takes it back. Jobs hold in Closed too, so also every job closed by hand. (The company's rule "A job does not close while its unit is in repair" was left out; with it this design is refused.)
- At 14aaa8c40 neither design held anything in Closed, and "Checked" by hand worked. So this is new. It breaks the principle of round 1: a unit may never be stuck. `mutualWaitProblem` does not see it: it returned null (it looks only at types with a waiting rule).
- Fix: a step between two stopped stages goes on holding only when the record can still give the unit back from there, going on and not back through the stage it came from. At the least: from every holding stage a move must lead out of the hold; where none does, the last such step is the give-back. With a second return that skips the check ("Return clean", Out > Available) there is a way out on paper only (undo, then return clean): a closed or success stage should not hold there either. "On hire > In our workshop > On hire" must stay held.
- Test: these two designs in the unit table (`hire`, `toCheck`, `undo`: holds in `hired` only), a property over the table (every holding stage can leave the hold), and on PostgreSQL: end, "Checked" goes through; undo, the rental holds again. One control.

**B. A step that hands the unit out is no longer refused when the unit is not there: the rental goes On hire and its unit stays Available.** `packages/postgres-provider/src/linked-step-runner.ts:486` (`if (!back.blocked.has(b.state)) return { outcome: 'letGo', stays: 'free' }`), before `keeps` and the unit's own ways are looked at.
- Design, ran: units have a stopped stage "Being prepared"; a rental does "Prepare unit" (Available > Being prepared), "Start hire" (Being prepared > Out), "End hire" (Out > Awaiting check). "Start hire" is now read as a give-back that also takes.
  1. Rental 1 is Prepared with Loader 1. Loader 1 is swapped: somebody changes the link to Loader 2, which is Available (the update has no stage condition).
  2. "Start hire": outcome `letGo`, can be confirmed: "Loader 2 is available already, not being prepared. Confirming finishes this record's part; it is not moved."
  3. Rental 1 is On hire with Loader 2, and Loader 2 is Available: the list offers it as free and the next rental can take it. Nothing says so. Before this round: `wrongState`, refused.
- The unit in this example even has its own move Available > Out; it is not tried.
- Fix: when the step also begins the next hold (`keeps`) and the unit is in a stage that can be booked, use the unit's own ordinary move to the step's stage, otherwise refuse as before. Nobody gets stuck: nobody holds such a unit, so it can be moved by hand. A plain give-back stays `letGo`.
- Test: that press, on PostgreSQL: the unit is Out or the press is refused, never On hire with an Available unit. One control.

## Not blocking
- The same kind of step while another record holds the unit is now `stillHeld`: a prepared rental can start its hire while its loader is in the workshop on Job B, and without the right to move units. The person reads "stays In repair: Job B still holds it ... does not move with it". This follows the letter of ruling (A) and refusing it could leave the rental stuck, so it is told, not wrong; the sentence should add that this record goes on holding (`keeps` is not set for `stillHeld`).
- A warning on the unit's OTHER move is silent on every route: `previewMoveWarnings` in the gateway gives up when neither the action nor the step's own move has a rule, though the executor would look at the unit's move from where it stands; the Task's new filter does the same. Needs a move added later into a stage that has a rule (listed: it does not carry the rule). Look at `elsewhere` too.
- The other way round, the warning of the unit's move is also shown when the outcome is `stillHeld` and the unit does not move.
- "moves a record this Task creates first" is said for every source that cannot be looked at (a booking, a clock, no binding), where it is not true. Customize makes none of these for a move today.
- Update the record: claim 1, the merged tip, 28 controls, shard 231, gates, "Left".

## What held up
- Round 2's four presses, in both orders, both through a check, and "Checked" by hand while held: the compiled design, `givesBack`, `holderTypes` and the tests say the same. `mutualWaitProblem` uses the same function. A taking step from Out to In repair stays a taking step. A cancelled or archived record lets go.
- Two people at once: a give-back between two stopped stages locks the unit FOR UPDATE and reads the holders again, because the state writer does not ask there. Two returns: the second sees another outcome and is refused as stale. A second taker that only finds the unit there takes FOR SHARE first; whichever is later sees the other.
- `stillHeld` asks for no right to move the unit, in the review and at Confirm; the right to read it and the policy epoch are still asked.
- B of round 2: `selected` without `each` is resolved; the line's own warning stands above Confirm and next to Ask for approval. The line's action asks for a confirmation (`humanRequired`), so the way that skips the review is closed to it. The line's revision is the one the Task opened with, so a line changed since is refused. Warnings on the page of the record, the approver's page and the assistant are unchanged.
- Runtime and compiler on a linked move: I compared `ordinaryMove` with `linked-step-admission.ts` and `linkableMove` line by line: confirmation, values, own linked step, the six kinds of binding, progress, a line's parent stage. They agree. The three they do not share are intended: an approval (left to a press by hand), a posting rule (asked where the step runs) and a type customers sign (refused for the whole type). The new test covers each.
- A design already compiled: nothing about holds is stored; they are read from the compiled moves, so a live design changes its meaning with this code and a roll back of a design brings back that design's holds. That is why A reaches closed records.
- No migration, grant, permission or currency choice in this round. No industry word decides anything.

## Controls
All 28: the `original` text occurs once in the file it names. The two re-pointed ones (`be-cannot-let-go-elsewhere`, `be-task-does-not-warn`) keep the same mutation and meaning. The three new ones take away what they name and their message is the one the test gives. Missing: one for A and one for B.

## GREEN-TAG-1 (12d1b3941, holds this tip)
- Nothing it assumes is broken. Its second stopped stage: the check's "Hand to the workshop" ends the check's hold, the job's "Open with a queued unit" stays a taking step (read, not run). It changes one line of `linked-step-runner.ts` and none of the hold files, so the next fix merges cleanly.
- It must take the fix for A: a check that can be reopened, or a rental whose return can be undone, is the next thing an owner adds to its design.

## Join notes for BATCH-256 (d8c936bb3)
- Migration: 0237 to 0242 are taken there; this becomes 0243 and GREEN-TAG-1's 0238 becomes 0244, after it. Nobody else restates `booking_move_open`. The number stands also in comments, controls and the snapshot. LOT-SERIAL-2 has a 0237 of its own; no shared function.
- Readers: `BOOKING_PERIOD_SURFACE_READER` (145) and `MOVE_CONDITION_OPERATION_READER` (147) merge without a conflict and stay wrong: 147 is LAYOUT_FILL there and the batch goes to 152. BOOKED-STAGES-1 has taken 153, so 154 and 155 if it joins first. LOT-SERIAL-2 (147, 148) and RATE-START-1 (147) clash as well.
- Shards: 221 to 231 are taken; the batch ends at 251, BOOKED-STAGES-1 at 257. `booking-edges-check` is estimated at 200 s: measure it.
- Text conflicts with 256, 18 files: ci.yml, package.json, run-matrix.sh, reachability-producers, expected-red-live-target, repository-hygiene, `surface-composition.ts`, `link-set-dependents.ts`, `billing-generate.ts`, `billing-quote.ts`, the gap table, THREE-IN-ONE-1's controls, `three-in-one.ts`, five of its journeys. In `surface-composition.ts` keep the whole block from `looked` to `warned`.
- BOOKED-STAGES-1 (47231dc57): on trial git carries the rename into `guard-move.ts`; no `settleSignedTerms` is left. More conflicts: `reader-rungs.ts`, `compiler.ts`, `surface-runtime.ts`. Its "Change the contract" does not carry rules made earlier on that stage.
- BOOKED-STOCK-1 is in 256 (0242). It replaces `booking_availability`, which this branch only reads. Test for the join: a unit two records hold is offered with its reason, before and after the first lets go.
- LOT-SERIAL-2 (d53e0eb52) also conflicts in `app-server.ts`, `surface-runtime.ts`, `ai-draft-kinds.ts`; RATE-START-1 (1098d65c4) in `billing-generate.ts`: keep its start and these From/To words, and test one bill with both.
- `three-in-one-one-unit.test.ts` part 1 (shard 235) goes red and must be turned, not deleted: after job A returns, Loader 1 stays In repair, the review names Job B, and it can be booked only after Job B returns it.

## Not verified
No PostgreSQL test, browser, control or production build was run by me; the lane's counts are its own. In A the refusal of "Checked" and in B the second booking are read from the code; the holding stages, the compile and the outcomes were run. My first script imported a test helper that opened a throwaway PostgreSQL container for some seconds; it removed itself and nothing was taken from it.
