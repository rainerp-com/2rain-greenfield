Verdict: REVISE
f5d0f478b3fb1f676ac2693358482823ecbe1bb6

Round 5. Read: the packet's own commits after d8177b5ff (bf1238bdc to f5d0f478b, merges left out), 0238 line by line, the writer, the reader, the runner, the state writer, the form, the approver's text. "Ran" means pure functions of this commit with node in a folder of my own; no database.

The stored hold is the right design, and it closes A, B and C of round 4. Two holes are left through which a unit that somebody has can be booked again without a word. Both are small to close.

## Blocking

**B1. When the customer answers a link, the record silently loses its unit.** `0238_record_holds.sql`, `record_hold_counts` ("made no move this row was not told of", `writer_xid > seen_xid`); `0203_customer_decision_stock_moves.sql:197` (`contact_decide`).
- `contact_decide` moves a record with its own UPDATE and writes the "transitioned" occurrence, but never tells the hold. The occurrence is newer than `seen_xid`, so the hold stops counting. The next press by staff does not bring it back (the `moved` branch leaves out a row that missed a move).
- The record names this door only for a unit that is moved by it. It overlooks the HOLDER.
- Ran on the three-in-one company: Jobs keep "Take unit in" and get Estimate sent, Approved, Declined, with "Finish" and "Give back" each doing "Back in service", and a customer link that approves or declines the estimate. Customize accepts all of it and it compiles: only the two decision moves themselves may have no step (`compiler/src/documents.ts`, `customerDecisionRefusal`).
1. Job A takes Loader 1: In repair, held. "Send estimate": still held.
2. The customer approves on the phone. Job A is Approved, the loader is in pieces, and nobody holds it.
3. "Back in service" by hand is accepted, or job B on the same loader finishes and "brings it back as the last one". Loader 1 is Available; it can be booked and handed out. No page says anything.
- Also: a later step of Job A that KEEPS the unit is refused when the unit was moved meanwhile, or when another record has it (`had` and `others`), so claim 1 "a record that has a unit is never refused" fails too.
- My walk (below), 3,000 walks with customer moves: 903 states "has it, the table says no", 21 units freed by hand, 11 freed by another record's step, 82 refusals of a record that has its unit. Without customer moves: none of these.
- The ruling says: a hold counts while its record is live and its link names the unit. The extra condition is there for a rollback; it must not fire on a move of today's program.
- Fix: replace `contact_decide` (body of 0203, whole) with one line after `record_transitions` that tells the hold; when the move is marked as cancelling it lets go instead. Do not simply call `record_hold_write`: it wants `north_star.principal_id`, which I do not see this door set; use an inner function both call. The card door (0117, two calls) is the same gap for a record that is itself paid. Then make it impossible to forget: the census `test/architecture/record-state-writers.test.ts` already lists every writer that names a move; each must tell the hold or say why it need not.
- Test: the three presses above on PostgreSQL, through the customer's own route, with a second job; one control that takes the line out.

**B2. The order of two changes decides whether a repair holds its unit, and nobody is asked or told.** `customization/src/linked-step.ts` (`betweenStopped`, `draftLinkedStep`), `render.ts` (`linkedStepSentences` speaks only of a step that is added or changed).
- What a step does depends on the list "cannot be booked while ...", but the question is asked only when the STEP is drafted.
- Ran, three-in-one company with a unit stage Needs repair, and "Take unit in" doing "Fetch for repair" [Needs repair > In repair]:
  - Only In repair stops bookings: the job takes the unit and holds it.
  - Then the owner tightens the rule: a unit that needs repair cannot be booked either. The same live step now passes the unit on, so new jobs hold NOTHING. By hand, or with another job's return, a loader at work becomes Available.
  - The approver reads only: "Blocks new bookings of Fleet units while it is In repair or Needs repair ... moving it on makes it bookable again."
  - The other order (list first, step after) asks: "After this, does this record still have the Fleet units?" Step first: drafted, nobody asked. Answering in advance is refused: "there is nothing to say".
- Steps first and the list later is how this repository sets up its own company (`three-in-one-setup.ts`: the steps, then "A unit in repair cannot be booked").
- "Left, listed" has half a sentence about it, but not that a step which HOLDS today stops holding, and claim 2 says that the order decides nothing.
- Fix: a change of the stages that stop bookings compares, for every live step, what it does before and after (`stepDoes`, both lists). For a step that comes to lie between two stopped stages the same question is asked in that form (and of the assistant), or the change is refused with a sentence naming the step. The approver reads one sentence for each step whose meaning changes. Let the answer of a live step be changed without taking the step off.
- Test: both orders give the same design, and the approver's text names the job. One control.

## Not blocking, settle in the same round
- **The proposed answer is wrong for the commonest hire.** `goesOn` is true whenever any action follows. "End hire" [Out > Awaiting check] into Returned, with "Close" or billing after it, proposes "Yes, it keeps it". Accepted, the closed hire still has the loader; "Checked" by the shop is refused until the hire is archived, and correcting the design later does not end holds that exist. Propose yes only when a later action of the record has a step on the same link; when yes is chosen and nothing on the record lets the unit go, say so before Send. It is loud, not silent, hence not blocking.
- `had` counts a hold on ANY unit over that link, ever, not only this one. No harm found; the comment says "over this link".
- The holds compare transaction numbers. After the database is moved by dump and restore into a new cluster these start low again: a move made under an older release would then not be noticed. One line in the record.
- A unit archived while a record has it: that record's step is refused ("unavailable") until its link is changed, as before this packet. Say it beside "nobody is stuck".

## 1. The writer
- Row security is forced with no policy, `search_path` is fixed, PUBLIC is revoked on the table and all three functions. EXECUTE on exactly `record_hold_write` and `record_holds_of` for `north_star_runtime`; `record_hold_counts` for nobody. No permission, role or person. Same pattern as 0132.
- Tenant and environment come from the trusted setting, the unit from the holder's own row; another company is refused (`booking_endpoint` of both). `exchanged` must match the last event of that record's own booking in unit, instant and revision, and an open hold on the unit that came back. `opened` needs both occurrences in this transaction and both links on one unit. I found no way for a person to make a false hold or a false release. Server code with the runtime login can, as with every other writer.

## 2. When a hold counts
- **The lane's model** is written apart from the product (`ruled` states the ruling again from what the owner meant), but by the same hand and in the same shape as `stepOutcome`. More important: it takes the table for granted. A hold in it is a number that is always right; "not told of a move" and "stood free since" are not in it, nor are a customer's move, an emptied link, an exchange, an opener or a third record. B1 sits exactly there.
- **Mine:** the real `stepOf`, `moveStepOn`, `linksThatHold`, `holdLinks`, with 0238's writer and conditions copied line by line, against possession kept separately; 2 or 3 records on two units, back, skip, write-off, reopen, cancel, archive, link changed, emptied and put back. Four seeds, 15,000 walks, 210,000 presses: nobody's unit freed, no holder refused. One difference, as the record says: a link changed away and back finds its hold again unless the unit stood free between.
- With an exchange (4,000 walks): right. With an opener (4,000): an opened record whose type has no step on the unit loses its hold at its first own move; see the join notes.

## 3. Locks
- Order is holder row, then unit row, then hold rows, everywhere: step, cancel, archive; `booking_apply` takes owner before unit as well. By hand only the unit is locked, then the holds are read in a new statement (READ COMMITTED), so a hold taken without moving the unit is seen. The review binds both revisions, so a transaction number taken before a wait cannot bury a new hold in a linked step. No deadlock two ordinary people would meet. Rare: a cancel that lets go of two units beside its mirror image; the database ends one.

## 4. Day one, rollback, an older program
- Live designs have no `keeps`: steps out of a free stage begin to hold from the next press, the rest does what it did. No backfill, and it is said. An older program beside the new one moves a holder untold, so that hold ends: today's behaviour. The rollback test is real and checks both directions.

## 5. The words
- Right in the form, for the approver, for the assistant, and in the review ("goes on", "comes back when every one of them has let it go"). Only the default is wrong.

## 6. As the base of HAS-NOW-1
- Yes, once B1 is cured at the cause. Each new source brings new doors that move records, so "not told, therefore gone" is the dangerous side to fail on; the census keeps it honest. A new source should get a small function of its own, not a twelfth argument. A thing without stages that stop bookings cannot be held yet; that is HAS-NOW-1's part.

## Controls
All 42: `original` occurs once. The 15 about holds take away what they name (read, not run). Missing: B1 and B2.

## Join notes
- **Numbers.** Batch 259 ends at 0255 and reader 171; 172 to 174 are given away. Readers 145, 147 and 148 become 175, 176 and 177 (or the next free ones there), GREEN-TAG-1's above them. 0237 and 0238 become 0256 and 0257; ONE-DOOR-1 has 0258. The numbers also stand in comments, controls, the snapshot and the record. No later body of `booking_move_open` or `contact_decide` on 259: 0205 and 0203 are still the live ones.
- **UNIT-EXCHANGE-1** (259's 0255). To lift the refusal, all of this: (1) `record_hold_write('exchanged')` after `booking_apply` succeeded and in its transaction, on BOTH routes: `booking-capability-executor.ts` (no stock) and `inventory-posting-service.ts` (stock). The first sets no `north_star.creation_action`, so the writer would answer `recordHold.outsideWrite`: set it there. (2) The instant as text from `booking_history.effective_at`; a JavaScript date loses the microseconds and gets `noExchange`. (3) Call only when the record has a hold over the link on the unit that comes back, else an exchange of another booking of that record is refused. (4) A linked step after an exchange must act on the unit of the open leg; today it moves the signed one and closes the hold of the other. (5) Stage moves after both stock transfers.
- **Until then the refusal does not exist in either branch**; both records only promise it. Write it at the join, in both orders: `roleProblem` in `booking-slot-exchange.ts` (form, assistant, apply), `addLinkedStep` on a link from the booking's owner to its booked type, and the compiler. Without it (4) happens in silence.
- **GREEN-TAG-1** (88d578bd1). `keeps: true` on the check's and the job's first step. `holdLinks` must take in opening links, or `writeOwnMove` tells nothing and the opened record loses the unit at its first own move (ran). `opened` needs a MOVE of the opener in the same transaction; a Return opens a check without one and is answered `notOpened`: there the check's own first step must take the unit, or the writer learns the Return. The opened record needs a rule for letting go when it is finished.
- **ONE-DOOR-1** (0e0e25e3b). Nothing of the hold code moves: it stands in `transitionRecordState`, before `recordMoveAfter`. Conflicts in `linked-step.ts` (twice), `module-runtime-interpreter.ts`, the gateway, the compiler. Its approval sentence "both are done, or neither" becomes untrue ("stays", "goes on"), and the approver must read `keepsSentence`. Its later slice, the customer's yes, must carry B1's line.
- **FACTS-1** (8f353c9df) carries this packet's round 2 (5ba039185) and adds seven lines to `record-hold.ts`: `waitsHere`, for its rule about records that link here. Merge this one first, take the hold files from here, and carry those lines into `typeOf` and `mutualWaits` (then renamed from `mutualWaitProblem`); lost, two records that wait for each other over such a rule are accepted.
- Text conflicts with 259 today: 32 files, none of them a hold file; `module-runtime-interpreter.ts` and `compiler.ts` need care. BOOKED-STAGES-1's rename in `guard-move.ts` as before.

## Not verified
No PostgreSQL test, browser or production build was run by me, nor the lane's own model. In B1 the design, the compile and the rule were run; that `contact_decide` writes the occurrence and tells no hold is read. In B2 the wider list was put into the design directly, as the packet's own test helper does; what steps become, the question and the approver's text were run. The deadlock answer is from reading. Of FACTS-1 only the file list and its change to `record-hold.ts` were read.
