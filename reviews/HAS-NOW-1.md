Verdict: ACCEPT
e35be22e0a6683f1b1fc8055a3e02432d12832b6

Round 3 (after "HAS-NOW-1 ROUND 2"). Earlier reviews: HAS-NOW-1.r1.md, HAS-NOW-1.r2.md. Read: 8e6e9e92b, 4c000fbdd, the merges
032ce6f36 and 41631857c, and e35be22e0, which was pushed while I read (only the Reopen sentence and its test). ACCEPT is for the code.
Before the join the lane must still finish the record: see "Must be in the last commit".

## Blocking
None.

## The points of the ruling
1. **The silent Write off: closed at the cause.** An action with a step on another record may now stand on the way; only what is given
   back by it or after it does not count (`record-finish.ts`, `unsure`). Write off is refused and names Return. The PostgreSQL test uses
   exactly the review's design and goes on to the closed rental and the job Done (read, not run). The control removes the right line.
2. **Random designs, both directions, my own generator** (36,000 designs with at most one step per action, as today; the unit's own
   stages, "keeps", a job that is never held):
   - about 20,000 refusals followed: every named action can be pressed, none is refused itself, none cancels, no record is locked in;
   - where one action that can be pressed gives everything back and the record can then end by its own actions: 0 silent finishes.
3. **The rest cases are two kinds, and they are not listed yet.** 323 situations out of about 351,000 finishes with something out.
   - (a) After Return the record can only end by TAKING something again: Return, then "Start second period" (hands a loader out), then
     its Return. Write off on the first day goes through in silence. Rare; list it.
   - (b) After Return the end has a step on the SAME unit that starts where the unit does not stand yet: Return leaves the loader In
     check, somebody brings it to Available by hand, and only then Close can move it on to Ready. Write off goes through in silence. This is
     round 2's defect again in a much narrower design. Cure, tried in a scratch copy: ask "does it stand there" only while the unit
     is still OUT (`at.out` instead of `links`), and call it `unsure` afterwards. All 14 unit tests stay green, no lock and no
     unpressable name appears in the 36,000. If it is not done, list it.
   The lane's reverse test leaves both kinds out on purpose (`strict`), so it cannot show them.
4. **Small points: done.** A step that cannot begin where the unit stands is not named; an end marked "still has it" gives nothing back;
   the Reopen sentence also names a posting and money (e35be22e0).
5. **Controls:** 19. Every original text stands exactly once; every pattern is the full test title; titles and expected words exist. I ran the
   three that need no database (`hn-engine-moves-unread`, `hn-two-ends-name-each-other`, `hn-own-step-gives-it-back`): each red
   in exactly its own test with the declared words. The other 16 need PostgreSQL.
6. **Merges kept both sides.** `booking-edges-exchange.test.ts` equals BOOKING-EDGES-1's; the state writer's stand-in answers
   the new question and still counts one booking read; nothing of the fix differs between 8e6e9e92b and the merge.
Run by me on the tip, pure: record-finish 14 of 14, cancel-effects 21 of 21, move-kind 17 of 17.

## Must be in the last commit (record only)
- `@@CTL@@` and `@@GATES@@` with real counts, the 19 controls red. The status still says "review round 1".
- The two kinds of point 3 (or the cure of (b)). LOST-UNIT-1: a lost unit whose hand-over moves stock still needs a false Return;
  line 43 promises more than that today.
- Claim 4: End may close a hire whose booking is still open; it now stands only in the round-1 history.

## What batch 263 must do
Migrations
1. 0261 and 0262 of this branch ARE 262's 0263 and 0264 (0262 and 0264 are byte for byte equal): keep 262's. 0263 here gets a number above
   262's highest (0268) and runs after 0266. 0266 does not replace the two functions this packet replaces, so its bodies stay
   right; point the controls and comments at the new file names. git also conflicts in surface-composition.ts, surface-runtime.ts,
   linked-step.ts, composed-application-runtime.ts, reader-rungs.ts, document-posting-engines.ts and generated lists.
With STEPS-1 (nothing turns red by itself for 2 to 5)
2. **Return itself may now have a second step.** `if (gives && unsure) continue` then drops Return whenever it also moves the job, or lists a
   trailer the hire never took: Write off is silent again. With up to three steps per action I found about 860 such cases in
   12,000 designs, and 0 today. Decide by where the OTHER record stands now: read its stage under the locks the list takes anyway;
   it can be pressed if it stands at the step's start or end. An empty link cannot. Red first: Return = loader back + job Done.
3. **"Only when it can" (`whenRefused: goOn`).** Such a step on another record never stops the action, so it is not "unsure".
4. **Close with "Clock out" in its own list.** This check runs before the steps, so Close is refused for the clock it is about to stop, and
   the list can never be done in one press. Leave out the pressing person's own clock on this record when the list stops it; others' still count.
5. Other steps (slip, bill lines, Hand over, Return on another record) are not looked at by `wayBack`. An action that also drafts a slip may
   refuse with nothing to take and would still be named. Treat what is not a move as "unsure" too, or ask the step's own check.
With GREEN-TAG-1
6. A record a step opened lets go of its unit when it finishes (`finishedLinks`, `record_hold_finish`). `mustGiveBack` does not know: an
   inspection with "Pass" (gives the unit back by a step) and "Fail" (no step) would have Fail refused, naming Pass, a false
   statement. Leave out the links `finishedLinks` returns. Red first with exactly these two ends.
With clocks: FACTS-1 and LINE-HOST-1
7. `clocks` of `booking_move_open` (0265) counts the record's own clocks only. Let `clocksStopped` read `hasNow`: then clocks on LINES count, and
   a forgotten clock and one of a closed account do not lock there either. Two answers to one question would contradict each other on one page.
8. HAS-NOW-1 finds a clock on a line already, and looks the clock-out up by the line's type, which is right. The sentence says "on this
   record ... presses Clock out": it must name the line. The page's line needs the time list of the LINE's type for the right to the name.
9. Tests: Close refused while somebody is clocked in on a line, allowed after; a forgotten one stops nothing; Close and a clock-in on a line at one
   moment (LINE-HOST-1's record says neither waits today: say which way it reads, no lock-out follows from it).
After the join run the random test with lists of steps, both directions.

## Not verified
- No PostgreSQL, browser, CI or full gates; the new PostgreSQL test and the 16 database controls are the lane's to show. I started no container.
- STEPS-1, GREEN-TAG-1, FACTS-1 and LINE-HOST-1 were read only where they meet this packet; points 2 to 9 are from reading, not from a joined tree
  (the count in point 2 is from random designs on this branch's code).
