Verdict: REVISE
d8177b5ffc06ebdcada213490f3ea9d22fd91716

Round 4. Read: the packet's own commits after 5ba039185 (d9e013679, 38f6e569c, 20c69e7e8, 31fa83721, ea295b0c4, d8177b5ff); merges left out. "Running" in the record is known and no defect. "Ran" means pure functions of this commit (`holdSteps`, `recordHoldProblem`, `holderTypes`, `moveStepOn`, Customize and the compiler) with node in a folder of my own; no database.

Round 3's own two stories are closed: a return through a check with an undo holds only while On hire, and "Start hire" on an Available unit is refused. But the rule still guesses, silently, for ordinary neighbours. At 5ba039185 the repair of A held while In work, the hire of B could be ended, and nothing of C was refused (that commit's hold rule was run on A and B, its runner read): the harm is new.

## My own model
Written from the ruling, with its own generator (I had read the packet's test first, but share no code or design list with it): each stage of a record has a meant unit stage, a move's step follows from the two, and a record has the unit after a step into a stage of its own (Prepared, Out for a hire; In repair for a repair). 2 to 6 stages, up to 3 more moves (back, skip, write-off without a step, cancel with and without a step), through a check or direct.
- Rule alone, 6 seeds, 135,000 to 157,000 different designs each. Repairs that take a unit from a stopped stage: about 5% are accepted although a working record holds nothing (7,126 of 134,889; 7,593 of 145,312; 8,246 of 157,333). Hires: 33 to 36 per seed.
- Presses, two records and two units, every order to the end and not only 6 presses: 64,078 pairs of designs with one way back per unit stage: in 2,865 a unit is reached that nobody can ever free without changing the link (B). Where the rule reads the holds rightly, no press and no hand frees a held unit: the runner is sound, the rule is not.

## Blocking

**A. A record that takes its unit from a stopped stage holds nothing once a move leads back to its first stage; with a plain "Reopen" the finished record holds for ever.** `record-hold.ts`, `begins`, `takenFrom`, `starts`: where a record begins is guessed from the shape of the moves. A first stage that something leads to is not found when no step takes a FREE unit.
Applied through Customize on the three-in-one company and compiled, without a word (unit: Needs repair > In repair, both stopped):
1. Repairs New > In work > Repaired > Finished; "Start work" [Needs repair > In repair], "Work done", "Finish" [In repair > Awaiting check]. Right: holds in In work and Repaired.
2. The same with "Put back" (In work > New) [In repair > Needs repair]: it holds in NO stage. "Back in service" by hand, or another job's return, makes Loader 1 Available while it is being repaired; it can be booked and handed out.
3. The same with "Reopen" (Finished > New) without a step instead: it holds in In work and FINISHED, not in Repaired. In Repaired the unit can be freed by hand; when finished, "Checked" is refused: "still holds it. Finish that first". It is finished. This is round 3's defect A again.
- The same: a check New > Checking [Awaiting check > Being checked] with "Stop check" back (holds nothing; compiled too), and a hire of a unit that another record prepared, with "Undo start".
- Also accepted: Prepare, Start hire, End hire [Out > Awaiting check], Undo return, and "Start unprepared" (Agreed > On hire) without a step. On hire is reached with and without the unit, so the ruling refuses it. It is accepted and holds in Prepared and CLOSED, not On hire: freed by hand during the hire, stuck after it.
- And: Start hire, End hire [Out > Awaiting check], "Reopen" Closed > Reserved [Awaiting check > Available] is refused; put a Draft stage before Reserved and it is accepted, and Closed holds.
- Fix: do not infer the start. Walk pairs (stage, has it or not) from the stage in which records are created (`typeOf` already reads `initialState`; the operation catalog must give the same to the runtime), as `unclearInModel` in the packet's own test does; hold where every way in has it, refuse where both occur and a later step depends on it. Only "passes on or goes on" is then left to decide.
- Test: these designs in the generator (see "The packet's test"), and 2 and 3 on PostgreSQL. One control.

**B. A hire that does its own check can never end once its unit is somewhere else, and nobody can free the unit.** `record-holds.ts` `stepHold` (a step that is in `gives` and `takes` is `other`) and `linked-step-runner.ts` `moveStepOn` (`other` is refused when the unit is elsewhere).
Applied, compiled, ran: Hires Agreed > On hire > Returned > Finished with "Start hire" [Available > Out], "End hire" [Out > Awaiting check], "Check done" [Awaiting check > Available]; Breakdowns "Fetch" [Out > In repair], "Give back" [In repair > Available].
1. Hire 1 is On hire. The loader breaks down and is fetched: In repair.
2. "End hire": refused, "Loader 1 is In repair, so it can't be moved to Awaiting check. Move it back to Out first".
3. "Give back": Hire 1 still holds it, so it stays In repair; the breakdown is finished.
4. "End hire": refused again. "Back in service" by hand: refused, Hire 1 holds it. No action is left but archiving the hire or a Customize change. A single "Send to repair" by hand during the hire does the same without any second record.
- "End hire" gives the unit back in every sense the ruling uses, yet it is read as "goes on" because the hire itself presses "Check done" later. So claim 1 ("whoever holds a unit can always finish ... wherever the unit was moved since") is untrue. In 5ba039185 this press went through (`stillHeld`, or `letGo` with `keeps`).
- Prepare > Start hire is the same shape: a fault is found on a Prepared loader and it goes to repair by hand; Start hire is refused (right), and Back in service is refused too, because the hire holds it.
- The shapes "made ready, out, back" and "out, check, back" cannot be told apart from the moves. Fix: refuse a step that goes on only when the unit is in a stage that can be booked (round 3's B, nobody is stuck there). When it is in another stopped stage, either the step goes on and says so (as in round 3: nothing is given out, the unit stays stopped), or the hand press that brings the unit back is open to whoever may make it. The orchestrator chooses, since ruling (B) read by the letter refuses both; it must not end with neither.
- Test: the four presses above on PostgreSQL, and in the generated walk "from every reachable state both units can become free and every record can finish". One control.

**C. An ordinary design is refused with advice that cannot be followed.** `unclearProblem`, `why: 'back'`.
- Ran: Prepare, Start hire, End hire [Out > Available], "Not collected" (Prepared > Agreed) [Being prepared > Available], "Undo return" [Available > Out]; and a standing order Active > Prepared > On hire > Active with "Close". In both everybody can tell when the unit is held.
- The sentence: "After “Start hire” nobody could tell ... Take the linked step off “End hire”, or let “Start hire” lead to a stage of its own." Start hire has a stage of its own. Without the step on End hire the loader never comes back; in the first design that is refused again, with "Change “Start hire”". So the sentence names the wrong step, and the owner cannot get out.
- The record lists only "two undos at once ... 5 of 1,139". The standing order has no undo. In my model about 14% of the hire designs are refused though clear; part of them can be defended, these two cannot.
- Such a design that is live blocks EVERY later Customize change of the company, also one on Customers, with this sentence.
- Fix: comes with A's walk. Whatever stays refused must name a change that is then accepted; the test should apply it.

## Not blocking, but settle it in the same round
- **Two hires can have one loader.** Hire 1 is late; Hire 2 "Start hire" on Loader 1, which is Out: `alreadyMoved`, "was already Out. Confirming records that", and both are On hire. Ruling (B) says a step that takes is refused when the unit is not where it starts. The record calls it ruled in round 254; that was said of two jobs. It also happens in a SECOND step, which the record denies: Prepared, link changed to a loader that is out on Hire 2, Start hire. At the least name the other holder in the sentence; refuse a second step like an undo.
- **By clicks a second way into a holding stage cannot be added,** undo or not: ran on the three-in-one company, "Open with the unit in" (Draft > Unit in repair) is refused, and the sentence asks for a linked step "in the same change", which that form cannot send. Judge the finished draft at Send, or let the form carry the step.
- "Nobody could tell which" about a stage that never lets go (`never`) is worded well; `holdSteps` returns null when a type never gives back: then nothing holds and nothing is said. The owner's choice, but the preview could say it.

## The packet's test
- Independent in its meanings: it knows what each move means and does not call the rule to decide. It reaches the designs of the three earlier rounds (both orders of return, through a check, undo, failed again, swapped while prepared). Its counts are real: 676 designs, 463 refused, 1.5 million states, 18 seconds here.
- Its blind spots are exactly A and B: every design takes a free unit first; no record does its own check (`goesOn` is only Prepare > Start); "Reopen" and undos are only tried on those; a refused `goesOn` is expected without asking what is left to press; and its unit has a way by hand from repair to a check, which hides the stuck unit.

## Ordinary designs I tried (about 40)
- Read rightly: plain hire; undo of the return, direct or from a check; undo of the start; both; prepared, with put back or undone hand-over; own check with damage; breakdown and back; off rent then collected; lost with or without its own stage; standing order without preparing; start at once or prepared first; job plain, with undo, off a queue, "failed again", through Draft and Planned, both ways in; a check that is redone.
- The repository's: THREE-IN-ONE-1's company compiles and holds as meant. GREEN-TAG-1's two companies are accepted (its check holds in Being checked, its job in Unit in repair), also with "Put back in the queue", "Stop check" and "Check again" added. BOOKED-STAGES-1's form makes no step that moves a unit's stage, so the refusal cannot reach it.
- Wrong: the designs of A and B. Refused wrongly: C.

## What held up
- One function: the state writer, the linked step's review and confirm, Customize and the compiler all go through `holdSteps`; the page and the assistant show the runner's answer. No second copy.
- An undo takes the unit only when nobody else holds it, reads the holders under the unit's row lock, and the review names them. Two undos at once: the second is stale.
- `keeps` is gone everywhere it was read. No migration, grant, permission, tax or currency choice in this round. No industry word decides anything.
- "What changes on the day this code runs" is true as far as it goes. Missing: live records of design A lose their hold or keep it when finished; a live hire of design B whose unit is in repair that day can be ended neither by itself nor by hand; and an unclear live design blocks every other Customize change, not only one on that type.

## Controls
All 32: `original` occurs once, the named tests exist. The two that need no database (`be-undo-keeps-the-hold`, `be-unclear-hold-accepted`) I ran: red with the declared message, green when restored. The other two new ones and the three re-pointed ones take away what they name (read). Missing: one each for A and B.

## Join notes for BATCH-258 (on BATCH-257, 8226b1899)
- Migration 0237 is taken; 257 ends at 0245 and BOOKED-NUMBER-1 has 0246. This becomes the next free one, GREEN-TAG-1's 0238 one after it with this body whole. Only 0205 defines `booking_move_open` in 257, and BOOKED-NUMBER-1 does not touch it. The number stands also in comments, controls and the snapshot.
- Readers merge without a conflict and are WRONG: `BOOKING_PERIOD_SURFACE_READER` 145 and `MOVE_CONDITION_OPERATION_READER` 147 lie below 257's maxima (surface 154, operation 155), so an older program would accept a release it cannot read. Take 156 and 157. BOOKED-STAGES-1's 153 is taken by DOCUMENT_SENDING there; it needs a new one too. GREEN-TAG-1's 147 to 149 come after.
- Shards 221 to 232 become 254 and up; BOOKED-STAGES-1 also claims 252 to 257.
- Text conflicts with 257, 22 files: ci.yml, package.json, run-matrix.sh, reachability-producers, expected-red-live-target, repository-hygiene, `app-server.ts`, `surface-composition.ts`, `surface-runtime.ts`, `link-set-dependents.ts`, `ai-draft-kinds.ts`, `billing-generate.ts`, `billing-quote.ts`, `module-runtime-interpreter.ts`, the gap table, THREE-IN-ONE-1's controls, `three-in-one.ts` and five journeys. None of the hold files conflicts.
- GREEN-TAG-1 (914e38ab6) does not hold round 3 yet. New conflicts: `compiler.ts` and `apply.ts` (keep BOTH last checks, its `openedStagesProblem` and `recordHoldProblem`), `booking-edges-world.ts`.
- BOOKED-STAGES-1 (feeb15226): `settleSignedTerms` is `settleEditLimits`; this branch calls the old name in `guard-move.ts:665`. Search after the merge, git says nothing if it goes wrong elsewhere. Conflicts also in `reader-rungs.ts` and `compiler.ts`.
- LOT-SERIAL-2 and BOOKED-STOCK-1 are in 257: no shared function; `booking_availability` is replaced there and only read here. BOOKED-NUMBER-1 (3d0a816a2): same 22 files, no hold file; test a serial-numbered unit that two records hold.
- RATE-START-1 (285b5ec12): conflict in `billing-generate.ts`. The review must show its corrected hand-over in these From/To words; test one bill with both.
- `three-in-one-one-unit.test.ts` part 1 (shard 235) goes red and must be turned, not deleted.

## Not verified
No PostgreSQL test, browser or production build was run by me. In A and B the holds, the compile and every outcome were run; that the state writer then refuses "Checked" and "Back in service" is read from `holdersOfMove` and its caller, as in round 3. That the lifecycle form cannot send a step along is the record's own statement. My model's shares count random designs, not what businesses draw.
