Verdict: REVISE
89c64591b9f6571af45dec8ddc20426664b691ec

Round 2. The first review (03faf1caf) is kept as HAS-NOW-1.r1.md. Judged: 2b73bd6ce, 2c330b76a, eb2eb4dbb and the merges up to
this tip. The branch moved from 6ceb688b8 to this SHA while I read; the only new code is eb2eb4dbb, and all checks were run again on it.

In short: both locks of round 1 are gone and I could not build a new one. One thing went too far the other way: a normal design now
closes a hire in silence with the loader out, although "Return" is there to press. Small fix, one place.

## Blocking

**B1 (medium). A later action that also moves another linked record switches the check off.**
`packages/postgres-provider/src/record-finish.ts:224` (`!links.includes(one.link)`), with 241-256.
A way back counts only if it can be walked to an end of the record, and every action with a step on a link over which nothing is
out is left out of that walk. That is right for an action that must be pressed to get the thing back. It is wrong for what comes after.
- The owner builds a hire: Start (hands the loader out), Return (On hire to Returned, takes the loader back), Close (Returned to Closed,
  its step sets the linked JOB to Done), Write off (On hire to Written off). Each action has one step, as Customize allows today.
- The loader is with the customer. Somebody presses Write off. It goes through and nothing is said. The way "Return, Close" is thrown
  away because Close touches the job, and a job is never something the hire "has". So "no way back" is the answer, although Return
  can be pressed at this moment and gives the loader back.
- Then the loader is stuck as well: the written-off hire still holds it, no action leads on from there, and "Take back" on the loader by
  hand is refused while it is held. Only archiving the hire frees it.
- Round 1's code refused this in words ("Press Return first"). Checked: I compiled exactly this design with the real compiler and asked
  both versions. Round 1: Return. Now: nothing. Without the step on Close, both say Return.
- Fix: such a step only spoils what is given back AFTER it on the way, never what was given back before it. Let the walk go on through
  that action and carry a mark "not sure"; an action that gives something back behind the mark does not count. `press` is cut at the
  last give-back already, so no unsure action is ever named. If the job then stops Close, that is the owner's own rule, in
  its own words, with the loader home. I tried this in a scratch copy over the same 24,000 random designs: the design above names Return
  again, no record is locked in, and the silent finishes of this kind fall from 252 to 2.
- Test: the design above (Write off names Return; Return, then Close). The random test cannot see this: its steps are all on
  units, and it only follows refusals that appear. Add: where one action that is pressable now gives everything back and leads to
  an end, finishing without it IS refused; and give some random actions a step on a record that is never held. One control.

## Round 1's defects
- **Old B1, closed at the cause.** The engines' own bindings are read (109-126). Issue, part and full payment are not refused; Void waits.
  I tried to add an ordinary "Close" to a type with money owed: the compiler refuses it, so Void is its closing act, as the record says.
  The undescribed-engine rule does not switch the check off for real designs: over the lane's own world and the big three-in-one company
  (383 operations) no undescribed engine names a type that books, clocks or takes something. Jobs, rentals and hires still finish where they should.
- **Old B2, closed.** Over 24,000 random designs of my own (the unit's own stages, "keeps", steps between stopped stages, unit moves by
  hand), about 9,200 refusals were followed: none ended in a lock. The one kind of unpressable name is small point 1. Archived unit: closed.
- **Forgotten clock:** as ruled; same comparison as the time list's own mark; a fresh clock still stops. Name and time only for who may see them.
- **Outside persons:** the customer's yes has its own door and is not asked; money moves return before any question (471).
- **Race test, line and header, Reopen in Customize, serial numbers accepted, lost unit:** done. No lock was changed; ADR-0094 point 9 holds.

## Small, not blocking
1. A step that has nothing to do with stopping bookings (Available to Checked), on the very unit that is still out, is walked as if it could be
   pressed; it refuses. Only a design that never works gets there. One line: skip `does === 'other'` while that link is out.
2. **Lost unit in the usual rental set-up.** Where the hand-over also moves the unit's stock, the action `..._unit_move_stock` names the unit type and says
   nothing of its moves, so it "leads on" from every stage and "Lost" is never last: a false Return is asked again. Checked on the
   three-in-one design: with that action 1 booking asked back, without it 0. It moves no stage: say so, or list it (the record promises more).
3. An ending action whose own step is marked "still has it" counts as giving it back (409): a hire may end and keep the unit while another
   action returns it. `letsGo` of eb2eb4dbb is the right question there too. It was so in round 1.
4. eb2eb4dbb: End closes a hire whose loader is still handed over by booking. This is how it worked before the packet, the page says it and nobody
   can book the loader twice. But the loader stays "in use" until somebody opens the closed hire and presses Return. Claim 4 of the record should say so.
5. The new Customize sentence about Reopen looks at drawn actions only; an engine's move out of a last stage is not mentioned. A miss in words.

## Tests and controls
- All 18 controls of the packet: the original text stands exactly once, test names and expected words exist. The 68 controls of all packets
  on files changed since round 1 were counted at 6ceb688b8: each exactly once, no double names.
- None weakened: the changed older tests come from BOOKING-EDGES-1 and BATCH-260; `merge-running-time` hands over after Close, same assertions.
- "Closing against clocking in" was renamed to what it proves, and a new test holds a clock-in open while Close is pressed.
- Nothing proves the round-2 loosening does not go too far: see B1.

## Join notes
- **STEPS-1 makes B1 much more common**: with up to four steps on one action, Return itself may also move the job, and then falls out of the
  walk directly. After that join, decide by where the other record stands now, not by "we do not have it". Also find `keeps` by the step's
  id (the record says so).
- GREEN-TAG-1: 0263 must run after its migration, and its `opened` holds go through the same walk. `record_open_clocks` should read `hasNow`.
- FACTS-1 takes `hasNow` as it is. 0263 starts from 0262's bodies; rebuild it if 262 changes them.
- The record still has `@@CTL@@` and `@@GATES@@`: not to be joined before they are filled with real counts.

## Not verified
- No test, control, PostgreSQL file, browser or CI was run by me; PostgreSQL results are the lane's to show. Migration, triggers, page and both
  race tests were read only. That a hold stays on a closed hire I take from the lane's own test, not from a run.
- By accident a helper I imported to compile the lane's test design started a PostgreSQL container twice (about 20 and 13 seconds). My script asked nothing
  of it, both removed themselves, no other container was touched.
- That regenerated files (schema snapshot, CI list, older-designs fixture) equal what their scripts produce.
