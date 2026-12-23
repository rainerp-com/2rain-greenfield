# HAS-NOW-1 — One place says who has what now, and a record does not finish while it still has something

Status: IN PROGRESS (built; controls and neighbouring PostgreSQL files still running, results below not filled in)
CI tier: pending full
Branch `packet/HAS-NOW-1` from `packet/BOOKING-EDGES-1` 7e3381ce8 with `packet/BATCH-260` 19e9d2733 merged in. Critical by path: migration 0263. No permission, role, table grant, EXECUTE grant, Customize change kind, AI exception, dependency or reader rung added.

## Start
- **Exists, reused:** `platform.record_holds`, its writer and its reader (BOOKING-EDGES-1): what a linked step took and what an exchange passed on. The booking engine's `inUse`, the clock's open entry, the single state writer's check (`record-state-move.ts`), the read of a record's open bookings (0205).
- **Missing:** a unit a booking handed over, and a person's running clock, were not in that table, so nothing could answer "who has it?" for all blocks. A record closed while its unit was out (unless its role was limited to stages) or while somebody was clocked in.
- **Slice:** the same table points to those two engines' own rows; one reader answers with a value; "may this record finish?" asks it once.
- **The pairs of this cause** (`block-pairs.ts`, "now"): stages + time is now together. Links + bookings, bookings + cost and bookings + time stay gaps: they compare two facts, which this packet does not do.

## Claims
1. **One answer, as a value** (`who-has.ts`): who has the record, since when, until when if a booking agreed it, by which step, role or clock, what the record itself (or a line of it) has, and how many others wait. Times are read from the engine at that moment, so a corrected hand-over is corrected here.
2. **One writer in the same transaction.** Triggers on the engines' own tables write the row, so every route is covered: a press, a linked step, an exchange, an import, a correction, the timer. Neither engine's function is restated. A row holds no time, person or quantity of the engine, and counts for nothing once the engine's row is over.
3. **Free means nobody has it**, whichever block handed it over.
4. **A record does not finish while it still has something a person can give back.** It finishes by an action after which no action leads on, or by one marked as cancelling. Bookings answer in their own words, a clock says "Clock out", a step names the action that gives back. Every staff route to a stage change meets it, also a linked step and an engine; the customer's answer on a link does not (listed).
5. **Nobody is locked in.** Not asked: a booking whose role has no Return any more; a clock whose person's account is closed, or whose block is gone; what a step took when no action from this stage gives it back, or when the way back leads to no end. Archiving is unchanged.
6. **The pages** of both records say it. A holder and its times are shown only to somebody who may read that record and, for a booking or clock, its bookings or time list. Others read "A record that is not shown to you has it."
7. **Older records.** What is out or clocked in when the migration runs is filled in from the engines' own rows; what a step took before 0262 stays unknown, as before.

## Decisions
- **A serial number taken by a slip does not stop a record, and is not in the table.** The program cannot tell a part that was built in from one that was lent, and refusing would lock every job that used a numbered part. A booked unit's own number is covered: its booking has it. "Where did this number go" already answers the rest. If a lent part should stop a record, the owner must be able to say "lent" on the slip: a packet of its own.
- Money held stays with its own block: it warns, and refusing would be a new rule.
- An action that a "Reopen" can undo does not count as finishing: a miss, not a lock-out.
- The refusal of a clock says how many people, not who: names need the right to the time list.
- GENERAL RULE: no compile check changed. The refusal is at the press only, so no recorded change can be refused.

## Left, listed
- (d) "Mine" by what a person has now: not built, since (b) is not complete for numbers.
- **The customer's answer** (`contact_decide`, its own SQL) does not ask: a customer's yes that ends a record passes a running clock or a unit that is out, as before. It belongs with the packet that gives that door the other blocks (ONE-DOOR-1's follow-up).
- A person can still clock in on a record that is closed already (the clock's own rule).
- Somebody who forgot to clock out stops the record until they do it themselves; nobody can stop another person's clock today. The way round is Archive, or closing that person's account.
- A record of a type every company shares has no row (as the clock's events, 0256).
- The confirmation page does not say the refusal before the press; the press says it and changes nothing.

## Join notes
- 0263 replaces 0262's `record_holds_of` and `record_hold_own_move` (one condition and one question added) and stands after it. GREEN-TAG-1 and STEPS-1: start from these bodies.
- GREEN-TAG-1's `clocksStopped` and `notBooked` may read `hasNow`; FACTS-1 takes its value as it is. A record GREEN-TAG-1 opens is source `opened` and is already in the answer.
- STEPS-1: `giveBackAction` reads the first move step over a link; it must read all.
- ONE-DOOR-1 beside BOOKING-EDGES-1 (batch 262's note): `approvalLinkedSteps` still reads the signed link after an exchange. Not changed here.
- Edited outside the topic, small: `linked-step-runner.ts` (one code), `validation-refusal.ts` (one code), the two composition roots, `surface-runtime.ts`, `component-registry.ts`.

## Controls (`test/evidence/HAS-NOW-1.expected-red.json`, 11)
Not finished yet: running in the sandbox.

## Gates (Node 22.22.2, sandbox PostgreSQL 16, en_US.utf8)
Not finished yet: running in the sandbox. `has-now` 12 of 12 passed before the last small fix to `record-finish.ts`; it is run again on the final code.

## Test it yourself
1. Book a unit on a record and press Hand over. The unit's page says "Who has it now", with the record, since when and until when.
2. Press the record's last action (one that nothing follows). It is refused and says to return the booking. Press Return, then the action again: it closes.
3. Clock in on another record and try to close it: it says somebody is still clocked in. Clock out, close.
4. Or run it (about 2 minutes), after `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`: `node --import tsx --test test/postgres/has-now.test.ts`.
