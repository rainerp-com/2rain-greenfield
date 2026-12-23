# HAS-NOW-1 — One place says who has what now, and a record does not finish while it still has something

Status: IN PROGRESS (review round 2: code done; gates running)
CI tier: pending full
Branch `packet/HAS-NOW-1` from `packet/BOOKING-EDGES-1` 7e3381ce8 with `packet/BATCH-260` 19e9d2733 merged in, and BOOKING-EDGES-1 again at e471bc070 (round 9 done), BATCH-260 at aff80cee9. Critical by path: migration 0263. No permission, role, table grant, EXECUTE grant, Customize change kind, AI exception, dependency or reader rung added.

## Start
- **Exists, reused:** `platform.record_holds`, its writer and its reader (BOOKING-EDGES-1): what a linked step took and what an exchange passed on. The booking engine's `inUse`, the clock's open entry, the single state writer's check (`record-state-move.ts`), the read of a record's open bookings (0205).
- **Missing:** a unit a booking handed over, and a person's running clock, were not in that table, so nothing could answer "who has it?" for all blocks. A record closed while its unit was out (unless its role was limited to stages) or while somebody was clocked in.
- **Slice:** the same table points to those two engines' own rows; one reader answers with a value; "may this record finish?" asks it once.
- **The pairs of this cause** (`block-pairs.ts`, "now"): stages + time is now together. Links + bookings, bookings + cost and bookings + time stay gaps: they compare two facts, which this packet does not do.

## Claims
1. **One answer, as a value** (`who-has.ts`): who has the record, since when, until when if a booking agreed it, by which step, role or clock, what the record itself (or a line of it) has, and how many others wait. Times are read from the engine at that moment, so a corrected hand-over is corrected here.
2. **One writer in the same transaction.** Triggers on the engines' own tables write the row, so every route is covered: a press, a linked step, an exchange, an import, a correction, the timer. Neither engine's function is restated. A row holds no time, person or quantity of the engine, and counts for nothing once the engine's row is over.
3. **Free means nobody has it**, whichever block handed it over.
4. **A record does not finish while it still has something a person can give back.** It finishes by an action after which no action leads on, or by one marked as cancelling. What an engine does next is read from the binding it runs (`engineTransitionMoves`); an engine nobody described counts as leading on. Bookings answer in their own words, a clock says "Clock out", a step names what gives back. Every staff route to a stage change meets it, also a linked step. An action whose own step gives the unit back may end a record whose booking is still open: End closes the hire, its page says that the loader is out, nobody can book it twice, and it stays "in use" until somebody opens the closed hire and presses Return.
5. **Nobody is locked in, as far as this check goes.** Not asked: a move of money (issue, payment, credit; only voiding ends such a record); a booking whose role has no Return, or whose unit stands in a last stage of its own that stops bookings (lost, sold); a clock open longer than the business's "flag open after" hours, or whose person's account is closed, or whose block is gone; what a step took when it is archived since. An action is named as the way back only if it can be followed to an end: never a cancelling one, and one that is itself the end only where nothing stays out. A step on another record along that way spoils only what would be given back by it or after it. Where several are needed, they are named in their order. Where none do, the record finishes and its page goes on saying what stays out.
6. **The pages** of both records say it. A holder and its times are shown only to somebody who may read that record and, for a booking or clock, its bookings or time list. Others read "A record that is not shown to you has it."
7. **Older records.** What is out or clocked in when the migration runs is filled in from the engines' own rows; what a step took before 0262 stays unknown, as before.

## Review round 1 (REVISE at 03faf1caf): what changed
- **B1**, red first on PostgreSQL: Issue was refused with the unit out. Now Issue, part and full payment work, Void waits. A type with money owed has no action "Close": only the money engine moves its stages, so Void is its closing act.
- **B2**, red first: two ends that each named the other; an archived unit asked back. The way is now searched over stages and what is out, and 1,500 random designs follow every sentence to the end of the record.
- **Forgotten clock**, as ruled; the page says who, since when, and that the hours need correcting (only to a person who may see the time).
- "Reopen" on a last stage: Customize says that the wait ends there. A booked person who is also clocked in reads as both. A move of a record no longer touches rows that point to an engine.
- **Found by the first lane's neighbour runs** (`booking-edges-exchange` red): "End", whose own step takes the booked unit to its check, was refused because the booking was still open. A unit the finishing action itself gives back no longer stops it; its booking still has it until Return. `merge-running-time` now hands over after Close: no assertion changed.
- The race test proved nothing about its name: renamed, and a new one holds a clock-in open while Close is pressed. One test presses a line and its record at one moment (ADR-0094 point 9: line first, then header; no code changed).

## Review round 2 (REVISE at 89c64591b): what changed
- **The silent finish**, red first on PostgreSQL with the review's design (Start, Return, Close that also sets the job Done, Write off): Write off went through with the loader out. The way "Return, then Close" was thrown away because Close touches the job. Now Return is named; followed, the loader is home, the job is done, the rental closed.
- **The reverse rule** is in the random test: where one action that can be pressed gives everything back and the record can end after it by its own actions, no other end is silent. Its designs have jobs, checks, "still has it" steps and the unit's own stages. 1,500 designs in the test; 24,000 with each of seven other seeds: no silent finish, no record locked in. The old random test met the same designs again and again (its numbers were too large to be exact); both have a sound generator now.
- That test also found that a step on a unit already given back could be counted on where the unit does not stand; it is followed only where the unit is known to stand right.
- One allowance in the older random test, as ruled: a step on a record this one does NOT have may be stopped by that record (an archived job); then that action refuses in its own words, with the unit home.
- An action with an unrelated step on the unit still out is never named. An end marked "still has it" no longer counts as giving back. The Reopen sentence in Customize also names a posting or money that leads on.

## Decisions
- **A serial number taken by a slip does not stop a record, and is not in the table** (cut, accepted by the orchestrator; "one answer for every block" is not yet true for it). The program cannot tell a part that was built in from one that was lent, and refusing would lock every job that used a numbered part. A booked unit's own number is covered: its booking has it. "Where did this number go" already answers the rest. If a lent part should stop a record, the owner must be able to say "lent" on the slip: a packet of its own.
- Money held stays with its own block: it warns, and refusing would be a new rule.
- **"Reopen" switches the check off:** where an action leads on from Closed, closing no longer waits for units and clocks. A miss, not a lock-out; Customize says it when such an action is added to a live design, not for one that had it from the start.
- Who gets a unit when two people press at once is decided by the booking engine, as before; no control here belongs to it.
- The refusal of a clock says how many people, not who: names need the right to the time list.
- GENERAL RULE: no compile check changed. The refusal is at the press only, so no recorded change can be refused.

## Left, listed
- (d) "Mine" by what a person has now: not built, since (b) is not complete for numbers.
- **The customer's answer** (`contact_decide`, its own SQL) does not ask: a customer's yes that ends a record passes a running clock or a unit that is out, as before. It belongs with the packet that gives that door the other blocks (ONE-DOOR-1's follow-up).
- A person can still clock in on a record that is closed already (the clock's own rule).
- A person can be stopped by somebody else's fresh clock until it is stopped or passes the limit; nobody can stop another person's clock.
- **Still silent, on purpose:** (a) the only action that gives the unit back leads on only by taking it again; (b) an action with a step on another record (a job, or a second unit this record never took) must be pressed BEFORE the one that gives back: whether it can be is not known here; (c) a way that ends only by cancelling; (d) more than ten links out at once.
- **LOST-UNIT-1:** where the hand-over also moves the unit's stock, the action `..._unit_move_stock` names the unit's type and does not say that it moves no stage. "Lost" is then never a last stage, and a false Return is asked for again. Not built.
- **Lost or stolen units:** closing works without a false Return only where the unit's type has a last stage that stops bookings and nothing leads on from (Lost). With a "Found" action, or no such stage, Return is the only way, as in the engine itself. The booking then stays out on the closed record.
- The named action may still ask for an approval, or wait for the owner's own rule: its refusal says so.
- A unit an exchange brought can be archived while the record still has it; "End" then cannot be pressed, any other end can, and so can Archive.
- Selling or retiring a unit that somebody has is not asked.
- "Has it" is also said of a booked person.
- A record of a type every company shares has no row (as the clock's events, 0256).
- The confirmation page and an approval request do not say the refusal before the press; an approved Close can still be refused. The press says it and changes nothing.

## Join notes
- 0263 replaces 0262's `record_holds_of` and `record_hold_own_move` (one condition and one question added) and stands after it. GREEN-TAG-1 and STEPS-1: start from these bodies.
- GREEN-TAG-1's `clocksStopped` and `notBooked` may read `hasNow`; FACTS-1 takes its value as it is. A record GREEN-TAG-1 opens is source `opened` and is already in the answer.
- **STEPS-1, needed there:** with several steps on one action Return itself may move the job, and `wayBack` then counts nothing it gives back (`gives && unsure`). Decide then by where the OTHER record stands now (does its step move it, or is it there already?), not by "we do not have it". Also: `wayBack` (`steps`) reads every step of an action, but `stepOf` finds `keeps` by the link: by the step's id there. A closing action that returns the booking of its OWN record must not be refused: this check runs before the steps.
- `record_open_clocks` of GREEN-TAG-1 and FACTS-1: make both read `hasNow`. An old `record_holds_of` that ran later would make every finishing move fail loudly.
- ONE-DOOR-1 beside BOOKING-EDGES-1 (batch 262's note): `approvalLinkedSteps` still reads the signed link after an exchange. Not changed here.
- Edited outside the topic, small: `linked-step-runner.ts` (one code), `validation-refusal.ts` (one code), the two composition roots, `surface-runtime.ts`, `component-registry.ts`.

## Controls (`test/evidence/HAS-NOW-1.expected-red.json`, 19)
@@CTL@@
- Round 1's lane: 18 of these (all but round 2's) and the four older controls that follow a moved text, each red for its declared reason and restored, on 032ce6f36 (round 1); `cancel-effects-role-named-to-non-reader` on 4b4ce6c36, once its stand-in was repaired.

## Gates (Node 22.22.2, sandbox PostgreSQL 16, en_US.utf8)
@@GATES@@
- Round 1's lane, not a run of round 2's code unless named: 64 neighbouring PostgreSQL files green (seven of them on 6ceb688b8, the rest on 032ce6f36). On 850e97ba5: `has-now-finish` 8 of 8, `combined-business-rental-approval` and `-role` (red before with BATCH-260's interim test, repaired there), 953 unit tests on 4b4ce6c36, typecheck, production build, lint. The architecture suite: 415 of 422; six of the seven red need a real Docker or a login that is not root (CI has both), the seventh was an overfull shard 276, packed since and green.

## Test it yourself
1. Book a unit on a record and press Hand over. The unit's page says "Who has it now", with the record, since when and until when.
2. Press the record's last action (one that nothing follows). It is refused and says to return the booking. Press Return, then the action again: it closes.
3. Clock in on another record and try to close it: it says somebody is still clocked in. Clock out, close.
4. Or run it (about 2 minutes), after `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`: `node --import tsx --test test/postgres/has-now.test.ts`.
