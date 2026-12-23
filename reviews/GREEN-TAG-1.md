Verdict: ACCEPT
eaca792fa1f30176d1d09599f49d076fa00841c3

Round 3, short. Read: the packet's own commits since 38bc283f6 (face9c277, b08eaf833, 34e10a898, ee2b4a5a9). Round 2 is GREEN-TAG-1.r2.md. "RAN" = I ran it in my own folder with node, no database.
ACCEPT is for the diff. It is NOT "join now": see "Joining 258 early".

## Blocking
None.

## Round 2's defect: CLOSED at the cause
`openedStagesProblem` now looks for an approval on the stages, and on the edits, of the record and of every line table (also a line under a line). Customize (on the finished draft of any change), the form's own question and the compiler ask this one function.
- RAN, refused in one sentence that names the line table and the approval: approval then opening, opening then approval, both in one change set, a second line table ("... and the approval of “Agree” on its Extra work"). The packet's tests add the assistant's draft and a hand-made release: `opened-stages` and `returned-unit` unit files, 18 of 18.
- RAN, NOT refused, rightly: lines without stages; lines with stages but no approval; an approved line with nothing opened; another record type with approved lines; a line type under two parents of which only the other one is approved (made by hand, no form can); approval taken off and the stage opened, one after the other or in one set.
- An approval at a LATER stage of the record is refused beside an opened stage. That is the ruling.
- No accidental refusal found in Customize: every place that writes the edit rule of a record with lines (`editorLifecycle`, receipt, slips) allows the first stage only until the owner opens more.
- A live design that breaks the rule (made by hand, RAN): every other design change is refused with the sentence until the approval is taken off, and taking it off is accepted. Running records go on. `editableIn` is not on main, so no such design can be live.
- Import, buttons and stage moves (read): this packet opens no new way to write a line; all line edits pass the record's own edit rule.

## The refused return (gateway, opened-record-run)
- One true sentence per reason. A stage is named only when every first move fails by its stage.
- Nothing leaks: what a linked record's stage says is asked only after the person's right to READ that record; missing and not readable have the same words.
- Nothing is written or kept differently: each new refusal is thrown before the move, inside the same transaction, and rolls back the return with it. The attempt is written afterwards, as before.
- New behaviour: a first move the person may not make is passed over and the next listed one is tried. The text a person confirms says exactly that ("or if that is not possible").
- An approval on the opened record's OWN first move cannot happen: the form does not offer such a move and the compiler refuses it. The approval on the linked unit's move is what was missing, and is tested before and after it is given.

## One connection
`onPoolOfOne` really sets the runtime login's pools to one connection, and its file is the same as on batch 258. The cases are: the assistant's plan and yes; a part against the release (both orders); an opening by a move, alone and six at once. They are coverage: this round changed no product code for them, so none was red on 38bc283f6. The cure they guard is round 1's.

## The changed figure in ee2b4a5a9
Right, and no wrong amount was accepted. It is BOOKING-EDGES-1's truth (N5), not RATE-START-1's: "From" shows the hand-over, "(agreed ...)" only where they differ, a fee keeps the agreed start. The cents are checked separately, in the stored charges and on the invoice, and did not change. In the computed merge with 258 both changes of `three-in-one-rates.ts` stand side by side, right, without a conflict.

## Controls
All 16 `original` texts occur exactly once (RAN), also in the computed merge with 258. By reading, the five new ones remove what they claim.
- None of the five has a red run I could find: run 51235468758 is older and ended with `tio-rental-billed-from-agreed-start` red. Run the five and that one again before the join.
- Watch `gt-refused-check-keeps-the-stock`: posting on a second connection may wait for a lock of the open return and end in a timeout, another failure than the one declared.

## Not blocking
1. The record is still round 1's: no round 2, no gates of this round, 11 controls instead of 16, shards 235 and 236 missing, and the number notes the ruling asked for are not there. No last commit `review round 2 done`.
2. OLDER, on main too: in the record's FIRST stage an approved line can still be changed. Job in Draft, extra work agreed at 100, set to 1,000: accepted, the approval stands. This packet neither made nor widened it. Name it in "Left" and give it a packet: "never edited" is not yet true there.
3. The person who may not make the first move is told of that right also when the new record has no linked record at all; the right would not help then.
4. "One unit checks record", "No fleet units is handed over" (round 2) still read badly.

## Joining 258 early (before BOOKING-EDGES-1 is finished): NO
**What an owner loses by waiting:** nothing they have today. They open the check by hand and must stop the unit themselves; it can be booked in between, as now.
**What they would risk:** this branch carries BOOKING-EDGES-1 at 5ba039185, whose hold rule was judged REVISE (reviews/BOOKING-EDGES-1.r3.md). It works in every company with linked steps, also one that never uses a check:
- Orders with an "Undo return": every closed order holds its unit for ever; "Checked" is refused and a later repair cannot free the unit.
- "Start hire" on a unit that is not prepared goes through while the unit stays Available, so a second customer can book it.
- On the day stored holds arrive there is no backfill. Checks and repairs under way hold nothing until their next step, so a unit in repair can be freed by hand. Ruling (6) ("main has no holds") would be untrue.
- A live check whose "Not usable" has no step would then keep its unit for ever (below).
Taking the hold code out of this branch is not a small edit. Join both together, BOOKING-EDGES-1 first.

## BOOKING-EDGES-1 round 5: what must change here
Read at its tip fec53fadf (after 3bcb833f4, unfinished). I walked this packet's design through its rule (`stepDoes`, `stepOutcome`), RAN:
1. **"Not usable" as designed now:** the check still holds, the job takes the unit too, "Return unit to service" answers `stillHeld`: the unit stays In repair for ever. Only archiving the finished check would end it.
   - With ONE stopped stage no linked step can let go: there is no move of the unit to make. So either the design gets a second stopped stage ("Awaiting repair"), as `composeSecondStop` has, or a rule is built: the record that is opened takes the unit over. For real owners the rule is better; the orchestrator chooses.
2. **Second stage:** "Not usable" (In repair > Awaiting repair) passes on: right, no word. "Open with a queued unit" MUST say `keeps`; without it nobody holds the unit in repair and another record frees it. With it the whole walk ends right.
3. **"Hand to the workshop"** has no step: the same trap as 1.
4. **A leak that this round would make, at a marked conflict** (gateway, `#reviewLinkedMoves`): the new rule answers "held by another record" as `wrongState` WITH the holders. This packet sends `wrongState` lines on BEFORE the holders' record IDs are hidden from people who may not read them. Taking both sides leaks them. Pass such a line on early only when it has no `heldBy`; test with a person who may read the unit and not the holder.
5. **Two holders, not said:** a unit already In repair for another job when it comes back: "Start check" takes it too (`shared`), and nobody read that before the yes. Ruling (4) wants the other holder named: in the Return's review and the assistant's plan, or the join says why not.
6. Correction to round 2: a NEW record never gets `held` or `goesOn` (it had nothing before), so `#firstMove` needs no sentence for them.
7. Conflicts: `patch.ts` (a step has `link` or `opens`; `keeps` only with `link`), `apply.ts` and `compiler.ts` (keep `openedStagesProblem`, take `mutualWaits`), interpreter (keep `operation.opens !== undefined`, drop `holdersOfMove`), `move-condition.ts` (both sentences), `booking-edges-world.ts` (both parameters).
8. `gt-repair-lets-go-for-another`: its text is gone (0 times); write it anew. The other 15 still fit. `returned-unit-rules` and `-assistant` S5 change with 1 and 2.
9. `composeApprovals` builds on the same steps: it needs the same change.

## BATCH-258 (read at 938225d38; computed in memory)
- **Next free now:** migration after 0252, readers after 161, shards after 265. BILL-AT-CAP-1 and SERVICE-DUE-1 are promised the same numbers. This packet needs six shards (231 to 236), the readers 147, 147, 148, 149 anew, and its 0238 after both of BOOKING-EDGES-1's, with 0237's body.
- **BOOKED-STAGES-1:** a stage both opened and locked is now LOUD, but late: Customize accepts it and the compiler refuses with a sentence that names another cause. Add `lockedStatesOf` to `openedStagesProblem`, both orders.
- **RATE-START-1:** expectations of "From" change only together with BOOKING-EDGES-1. Then look for other tests on 258 that read "From" of a billed time.
- **SUPPLIER-CREDIT-1:** its credit is an open item and its send-back a posting document, so `openedStagesProblem` covers both. Add one test each.
- `line-stock-draft.ts`: 258's text conflicts whole; put its tracking, returned quantity and "not again" into `readTakePosition`, or parts sent back count as taken.
- `record-writer-transaction.ts`: `attempt` optional in `hostWrites`; an opening inside a confirmed step joins it.
- `compiler.ts`: two conflicts, keep all five checks. `session.ts`, `catalog.ts`: both sides. The rest as in round 2.

## Not verified
PostgreSQL files, browser, typecheck, production build, full CI and the five new controls: not run by me; the lane's record gives no results for this round. That the 1,000 is refused on a live database is read from the test. Merges were computed, not built. BOOKING-EDGES-1 is unfinished and may change again.
