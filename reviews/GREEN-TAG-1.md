Verdict: ACCEPT
7724d9f0e8668cb9a1efe32de2275c3f5ae97340

GREEN-TAG-1, short read of the round 4 fix ("review round 4 code done"), against "GREEN-TAG-1 ROUND 4" in ROUND-254.md and my review of 1bfcaa456 (its join notes are carried over below, corrected). Read: every change of code, migration, test and control since 1bfcaa456. BOOKING-EDGES-1 c817b71f5 is joined; only its record, controls, tests and shards came with it.

In one line: the wrong unit is cured at its cause for all three ways; no blocking defect is left in this packet. One thing is owed in batch 262 and is a silent hole there until it is built (join note 1).

## B1, cured
- **One answer, before the step.** `beforeOpening` now keeps, by link, the unit the record stands for (`stands`). The plan (so the new record's own link) and `takeOver` (so the hold) both use that one and ask nobody again. A step that takes a unit anew overrides it with the unit it will really take, as the runner does.
- **Cancelled booking and no-show:** the hire's hold still counts before the step, so the answer is Loader 2, whatever became of the booking.
- **Loader 1 booked again before "End":** the same hold is asked first, before any booking, so again Loader 2.
- **SQL (0263).** `named` is the unit in the holder's own link only when the opener's hold on that very unit, over that very link, was let go by this move in this transaction; else `record_unit_now`, as before. The opener's link must still name something in the same company. "Made in this transaction", "the opener moved in it", same company, and the row lock on the unit all stand. Nothing wider is accepted. A record that passes the unit on without letting go first still goes the old way, which is right because its hold is open.

## The other paths have not changed
- Ordinary step without an exchange: the unit before and after the step is the same, so link and hold are as before. The step itself refuses if the record changed after the read.
- Return: read before it, the booking is in use; read after it, it was returned: the same unit in both.
- Exchange: its own part (what comes back) is untouched. Links copied from the hire are still read after the exchange, which is right: the hire then has the new unit.
- The same request sent again answers the same record.

## Would the test be red without the fix? Yes, by reading
`returned-unit-exchange-over.test.ts`, four cases (cancelled, cancelled with stock, no-show, booked again). With the old code the check's link names the first loader in every case, so the one comparison of link and both holds fails with its own words, "the check is about the unit the record gave away". It also proves the sentence before the yes, that the first loader has no holder and keeps its stage, that both holds meet at one instant, that "Checked" by hand is refused, and that the unit becomes free at the end.
The no-show is written into the table by the test, because no Customize action marks one yet: the record says so.

## Control
`gt-unit-asked-after-the-step` asks the plan again after the step. Its text occurs once; the check then links to and takes the first loader, and the declared words are those of the comparison above, so the reason is the right one. It covers the plan, not `takeOver` and not the SQL branch alone: broken by themselves they refuse the step (`recordHold.notOpened`) or leave the second loader without a holder, and the same four cases catch that. Good enough.
All control texts occur exactly once: 29 here, 69 of BOOKING-EDGES-1, 16 of CANCEL-EFFECTS-1. The rewritten `gt-repair-lets-go-for-another` and `gt-opened-moves-untold` still remove what they name.

## Ruling 2 (a record already open takes the unit over)
Written into the record's join notes with what to build and which tests are owed in 262 (by "Not usable", by "End", and once with another holder). Right place: nothing on this base answers "already open". See join note 1.

## The two owner sentences
Both are there, in the text the owner, the assistant and the approver read, with a unit test: "until it is cancelled, archived or in a stage from which no action leads on", with "Reopen"; and that nobody has the unit that came back where no first move is chosen.
Not blocking, the second one is not always exact:
- On a Return whose own record has the unit by a step (the case the record lists), "Nobody has the unit" is untrue: that record has it until its own step. "The Unit checks record does not have it until ..." is always true.
- After a Return the unit may stand Available and is bookable at once, not only "by its own actions".
- It is not said when a first move is chosen that has no step on the unit, which leaves the unit just as free.

## Changes to the join notes for batch 262
262 (aa75753d5) already holds this packet at 1bfcaa456. I computed the join of 7724d9f0e into it in memory: the fix lands by itself in `opened-records.ts`, in the renamed migration 0266 and in the controls. Conflicts only in ci.yml, package.json, run-matrix.sh (shards), the record, and two `booking-edges-recorded-*` tests (keep both sides' meaning). Regenerate the snapshot.
1. **SILENT, and in 262 today: "already open".** 262 has filled the seam with `openFollowUpOfNew`, but `#invokeOpening` still returns at `plan.already` (line 2843) without a take-over. Example: a job is open for Loader 1; "Not usable" on the check says "the Jobs record it opens then has Loader 1"; the check is finished and lets go, the open job gets nothing, and "Back in service" by hand frees a broken loader. Build ruling 2 as the record describes, with its tests, before 262 goes on.
   Two traps the record does not name: (a) where the opener is NOT finished and has no step on the unit ("Ask for a second look"), it does not let go, so the rule "only when this move let it go" finds nothing: skip the take-over there and let the review say the opener keeps the unit, else the SQL refuses the whole step; (b) the open job may already have the unit by its own step: then keep that hold and write no second one.
2. Settled: migrations are 0263 to 0266 and readers 185 to 189 on 262; my notes on 184 and on the clash of numbers are done for 261. FACTS-1's own 183 to 185 and its older copies of `booking_move_open` (0255, 0256) must still go when it joins.
3. Unchanged, still to do with STEPS-1, all SILENT: an action with a list AND an opened record drops one of the two without a word (refuse the design, or run them together); `passedLinks`, `stepOf` and `stagePutBy` read only the first step over a link, the last must decide.
4. New with STEPS-1: `beforeOpening` decides the unit before the whole list. If a step of the list exchanges or takes another unit, that answer is old by the end: decide it where the last step over the link stands.

## Not blocking, listed by the lane
An exchange pressed in the same instant as an action without a step on the unit: the action is refused, nothing is changed, and it works when pressed again. The person reads no reason for it. Low.

## Not verified
Nothing was run on a database or in a browser; that the four cases were red before and are green now is the lane's claim, which my reading supports. The lane's gates and the red runs of its 29 controls are still going: take the packet's end state only with them green. `returned-unit` (unit, with the new sentence test) did not finish in my time limit on this laptop. Batch 262 was read only for this join.
