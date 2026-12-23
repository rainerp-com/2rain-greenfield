Verdict: REVISE
38bc283f6c20b2e0582fa92690eef1cdeda5e22f

Round 2, own commits since 7b0ac6104. Round 1 is GREEN-TAG-1.r1.md. "RAN" = I ran it in my own folder, no database.

## Blocking (one)

B1 is closed for the record itself, but not for its LINES: an approved line can still be edited.
- Where: `packages/canonical-model/src/opened-stages.ts:63`. `settledBy` looks for an approval only on the header's own lifecycle. The other questions (edits, posting, open amount, signature) do ask header and lines (`own`); this one does not.
- RAN: quotes with lines, lines go Open > Agreed, "Agree" needs an approval, then `editableIn: ['Offered']`. Accepted and compiled without a word, in both orders. RAN in the packet's own company: an approval on "Pass" of `custom_jobs_findings` (jobs are editable in "Unit in repair") and of `custom_unit_checks_lines`: accepted and compiled too.
- What happens (read, not run on a database): a line's update has no rule of its own; only the header's guard protects it, and the opened stage widens that. An extra-work line of 100 is approved while the job is in repair. Anyone who may edit the job then sets it to 1,000. The approval stands and nobody is told; an approval is only made void by changes BEFORE the move.
- Before this packet: possible only in the header's first stage (an older weakness; name it). This packet carries it to every opened stage.
- Reach: the assistant's drafter and a change set through the service. The approval FORM leaves line tables out, so not from that form.
- Fix: look at the lifecycles of all of `own`, and name the line table in the sentence. The compiler and the finished draft then both refuse.
- Test that catches it: approval on a line's move, both orders, same change set, and the compiler's refusal of a hand-made release. Add a control that puts "header only" back.

## Round 1's findings

- B1, record level: CLOSED at the cause. One rule, asked by the compiler and on the finished draft of every change, so order does not matter. Tested for a move's approval, approval of edits, posting, open amount, signature, customer decision, a later stage, and a widened guard by hand. RAN: `opened-stages.test.ts` 8 of 8; both of its controls go red for the stated reason. No live design found that this would newly refuse.
- B2, the assistant's return: CLOSED for this design. The plan names the unit, the stock move, the record opened and its first moves; the yes binds the booking and its revision, the record's revision, the opening and the release. Without it the refusal is true. Rights are decided for the person on every record moved. Asked twice, one record is opened. No setting for AI employees skips the yes.

## Small, fix in the same round

1. An untrue refusal is left. `semantic-operation-gateway.ts:2739` says "is in a stage none of the first moves of X can start from" for every other outcome too. RAN: an approval on the unit's "Send to repair" is accepted and compiled; by reading, every Return is then refused with that sentence, although the stage is right and an approval is what is missing. One sentence per outcome (approval needed, refused, stage), with a test. Better still: refuse the design.
2. `#reviewLinkedMoves` (1756): when one first move is in the wrong stage and the right for the other is missing, the answer is "You need permission for ...", though that right would not help.

## Notes, not blocking

- Taking an approval or signature away and then opening the stage makes records approved under the old rule editable. The ruling allows it; the owner's sentence should say so.
- Words: "No fleet units is handed over"; "one unit checks record". The plan says "also does Send to repair" even when the unit already stands there. The answer afterwards does not name the opened record.
- `saveThen` in the document editor would chain a move that opens a record without saying so; Customize never writes it today.

## Races and second connections

- Closed: `#statedInstant` reads on the connection already held and a bad date rolls back to a savepoint. No raw second connection left on this packet's path. RAN nothing here.
- Check, unit and repair change in one transaction, so there is no bookable moment between them. A failed line against a release is tested (exactly one wins).
- Not tested: a PART asked for at the same moment as the release; an opening by a MOVE ("Not usable") and the assistant's return on a pool of one connection.

## Controls

All 11 texts, and the re-pointed CANCEL-EFFECTS-1 ones, occur exactly once (RAN). By reading each removes what it claims. Red runs seen by me: the two `gt-settled-*` only.
Missing: approval on a line (blocking above); one sentence per outcome; the part against the release; a refused stocked check that must roll back has a test but no control.

## What rests on the OLD hold rule and must change with BOOKING-EDGES-1 round 5

Read from its unfinished tip 7338a0ebe. There a step from a free stage takes; between two stopped stages it lets go unless the owner says `keeps`; a move WITHOUT a linked step changes nothing about a hold.
- Design, `test/helpers/returned-unit-setup.ts`:
  - "Not usable" from "Being checked" has no linked step, so the check would hold the unit for ever and the repaired unit never comes back. It needs a step or rule that lets go. The same for "Hand to the workshop" in `composeSecondStop`.
  - "Open with a queued unit" (Awaiting repair > In repair) must say `keeps`.
  - "Open with the unit in" finds the unit already in repair while the check still holds it: two holders until the check lets go.
  - The comment in `alsoMoves` cites a round-3 refusal that was withdrawn.
- Code: `linked-step-runner.ts` 423-560 (`otherHolders`, `moveStepOutcome`, `givesBack`), `record-holds.ts`, gateway 1756 on, and `#firstMove` 2658-2740, which must know the new outcomes (`held`, `goesOn`, `free`, `stillHeld`, `elsewhere`) or it gives the untrue sentence for them too.
- Tests: `returned-unit-rules` (check holds it by hand ~129; second holder ~157-187; ~206), `returned-unit-assistant` S5, the end states in `returned-unit-check`, `-repair`, `-stock`, and the compile in `test/unit/returned-unit.test.ts`.
- Control `gt-repair-lets-go-for-another`: its text in `record-holds.ts` is gone; write it anew against the stored hold. The other ten do not depend on the rule.

## Join notes

Numbers (all provisional):
- Migration `0238_record_open_clocks.sql`: BOOKING-EDGES-1 round 5 has its own `0238_record_holds.sql`. Different names, so git merges both in silence; the stream check then stops at load. BATCH-257 goes to 0247, BATCH-258 to 0251, BOOKED-NUMBER-1 has another 0248. Take the next free number after 0251, after both of BOOKING-EDGES-1's. It must carry 0237's body plus `clocks`; if 0237 changes, change it here too: git will not say so.
- Mentions to move: `move-conditions.ts` 22, 41, 58; `CANCEL-EFFECTS-1.expected-red.json` 35 and 57; `db/schema.snapshot.json` (regenerate); the record.
- Readers: `BOOKING_PERIOD_SURFACE_READER` 147, `MOVE_CONDITION_OPERATION_READER` 147, `OPENED_RECORD_OPERATION_READER` 148, `OWN_WORK_CONDITION_OPERATION_READER` 149, and BOOKING-EDGES-1's new `LINKED_STEP_KEEPS_OPERATION_READER` 148. BATCH-258 uses up to 159. All five go to 160 and up. They sit in separate files and merge in silence; the registry test finds equal numbers, not one that is merely too low. `BILLING_LINE_WORDS_SURFACE_READER`: 257's 149 wins over 145.
- Test shards 231-234 are taken; 258 uses up to 258. New ones from 259.

BATCH-258 (merge computed in memory only): conflicts in `operations-agent` `catalog.ts` and `session.ts`, `record-writer-transaction.ts`, `module-runtime-interpreter.ts`, `line-stock-draft.ts`, `billing-quote.ts`, `document-posting-engines.ts`, `surface-runtime.ts`, `surface-composition.ts`, `app-server.ts`, ci.yml, package.json and test lists.
- `session.ts` and `catalog.ts`: keep BOTH branches (`#returnStep` and the opening sentence; `#takeBackStep` and document send).
- `line-stock-draft.ts`: this packet moved the read into `readTakePosition`; 258 changed the old text (tracking, returned quantity, not again). Taking this side whole loses 258's work: put those columns into `readTakePosition`. The release condition "waits for its lines" then counts partly returned goods; test it.
- `record-writer-transaction.ts`: `hostWrites` makes a writer without `attempt`, and `join` reads `writer.attempt.whole`. Make it optional and invent no id. An opening inside `commitConfirmedSteps` must join, not throw "Nested record writer transaction".
- Keep the `withRecordRead` alias in `booking-capability-executor.ts`. Then run `returned-unit-stock`, `generate-pool`, `hs2-wait-for-itself`.

BOOKING-EDGES-1 round 5: `patch.ts`: a linked step may have `opens` without `link`, and `keeps` never with `opens` or `remove`; neither side alone is right. `compiler.ts` and `apply.ts`: keep `openedStagesProblem` and take the new `mutualWaits` (new in Customize, `older` let through in the compiler). `module-runtime-interpreter.ts`: keep `operation.opens !== undefined`, drop `holdersOfMove`. `linked-step-runner.ts`, `session.ts`, the gateway and `record-holds.ts` merge without conflict: read them by hand.
BOOKED-STAGES-1: `settleEditLimits` leaves types with lines out because they "are edited in the first stage only", which `editableIn` makes untrue. A stage the owner locked could then be opened. Add `lockedStatesOf` to `openedStagesProblem`, both orders, with a test. Keep both last checks in compiler and apply, and both warnings (`heldWarning`, the opening sentence).
BOOKED-STOCK-1: a unit in check or repair is not booked, so its stock can be sold (listed as HELD-STOCK-1). Test a refused check with its commit check active.
BOOKED-NUMBER-1: same conflicts as 257. Test: a numbered unit returns with its check, and its own number is free only after the release.

## Not verified

No PostgreSQL, browser, full suite or production build was run by me; the packet's counts, timings and red runs are its own claims. That an approved line can be changed on a live database is read from the code; that the design is accepted and compiled was run. The merges were computed, not built or tested. BOOKING-EDGES-1 round 5 is unfinished, so notes on it may change. The assistant's card was not looked at on a page.
