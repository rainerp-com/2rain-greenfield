# GREEN-TAG-1 — A returned unit is checked, repaired and released, and is never quietly bookable in between

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/GREEN-TAG-1` from `packet/BATCH-253`, with `claude/older-controls-254`, `packet/THREE-IN-ONE-1` (2c352ce08) and `packet/BOOKING-EDGES-1` (4e435dfe6). Critical by path: migration 0238, the inventory posting service's connection, the booking executor's transaction. No permission, grant, table, dependency or AI exception added.

## Start
- **Exists, reused:** a unit's stages that block booking; `addLinkedStep` (a move also moves the linked record); the hold of a record between its "take in" and "give back" moves (`record-holds.ts`); `guardMove` with refuse or warn; line stages (LINE-ROWS-1); parts from stock at cost (`line-stock*`); the clock on a record.
- **Missing:** a confirmed step could not open another record; a move could not wait for its own lines, parts or clocks; a record with lines could be edited in its first stage only; a page without a context offered no action for its selected line; Hold and Hand over said nothing about a unit in an "attention" stage.
- **Smallest generic slice:** three existing change kinds widened, in the Customize form and for the assistant alike: `addLinkedStep.opens`, `guardMove.requires` (`linesIn`, `partsTaken`, `clocksStopped`) and `extendLifecycle.editableIn`. No runtime code names a check, a tag, a repair or a unit; those words are design data of the test company.
- **Follow-ups:** under "Left".

## What it does (numbers of the brief)
1. **Return.** The return, the unit's stock, the new check, its lines and its first move ("Start check", which takes the unit out of booking) are one transaction and one confirmation. If any part is refused (a permission, a required value, a stage) the return is refused in words and nothing changes. A second press is refused; the same request sent again answers the same check.
2. **Checklist.** The questions of the unit's kind are copied onto the check. Each answer is the line's own stage. "Ready" waits for every line marked "Must pass" and names those unanswered or failed; so does "Usable with a note".
3. **Outcome.** Ready: the unit is free only if no other record holds it. Usable with a note: bookable, and Hold and Hand over say so before Confirm. Not usable: blocked. The last two open one repair, linked to unit, check and order, with the failed lines only.
4. **Repair.** It does not finish while parts are asked for and not taken, somebody is clocked in, or a re-check is not passed. Finishing lets go of its own hold only.
5. **Work added after release.** Refused: a finished record takes no more lines. Later work is a new repair, whose "Take unit in" puts the hold back.
6. **Cost.** Parts and time stand on the repair. The unit's own cost needs COST-MANY-1 (one type per company collects cost today): see Join notes.

## Decisions
- The warning is the stage role `attention` that already exists: a booked type in such a stage is named at Hold and Hand over.
- Answers are line stages, not an editable field: nobody can delete a failed question while the check is open. It costs a few clicks per line.
- The check's link to the unit is optional: a release refuses a required link that carries a linked move (its proof needs a record without one).
- `editableIn` is refused for a type with approvals, posting, open items or a customer's signature or decision, and for a stage no action leaves.
- A condition covers every move into the same stage.

## Left, listed
- Time can still be clocked on a finished record (the clock's own rule, unchanged): it lands on the repair and holds nothing.
- While a repair is open for editing, a person who may edit it can archive a finding through a route other than its page (the page's Edit shows the parts only).
- Archiving an open check ends its hold; the unit stays in its blocked stage until somebody presses it back by hand.
- "Ready" does not look at an older repair that only noted something and holds nothing.
- The Task result does not link to the record it opened; it is on both records' pages. The assistant's own plan for a return does not name it either.
- A step opens one record of one type, with at most 100 lines; more are refused.
- Damage charged to the customer is a typed invoice line; tax on it is the owner's.

## Join notes
- Migration 0238 replaces 0237's `booking_move_open` body and carries it whole (adds `clocks`; same name, arguments, grants). If BOOKING-EDGES-1 changes 0237 again, copy its body here. Its last commit did not yet say `review round 1 done`: that merge is owed.
- Provisional: reader rungs 147 (surface; BOOKING-EDGES-1's period, moved from 145 because RATE-CARD-1 holds it), 148 and 149 (operation); shards 231 to 233.
- COST-MANY-1: let Fleet units collect cost through the repair's link `custom_jobs_fleet_unit`; nothing here changes for it.
- BOOKED-STAGES-1 locks edits by stage and renames `settleSignedTerms` to `settleEditLimits`: `editableStages` (`apply/lifecycle.ts`) must keep refusing signed types.
- Edited outside the topic, kept small: `inventory-posting-service.ts` (posts on the host's connection when one is open), `booking-capability-executor.ts` (joins the host's transaction), `request-context.ts` (a lent connection is still the session's), `record-writer-transaction.ts`, `line-stock-draft.ts` (one read extracted), `docgen-capability-executor.ts` (one export), `surface-composition.ts` (moves of a selected line on a page without a context), test helpers of THREE-IN-ONE-1 and BOOKING-EDGES-1 (parameters).

## Controls (`test/evidence/GREEN-TAG-1.expected-red.json`; CONTROLS_HERE)
`gt-opened-without-its-first-move` (bookable while its check is open), `gt-failed-line-lets-go` (release past a failed line), `gt-key-not-from-the-step` (two checks from one return), `gt-refused-part-left-out`, `gt-repair-lets-go-for-another`, `gt-parts-not-asked`, `gt-running-clock-let-through`.

## Gates (Node 22.22.2, sandbox PostgreSQL 16, Chromium)
GATES_HERE

## Test it yourself
1. On a rental order press "Return Fleet unit". The review says it also opens a Unit check. Confirm: the unit reads "In repair" and one check waits, with the questions of its kind.
2. On the check, choose a line, press Fail or Pass. Press "Ready" with a must-pass line open: it names the line and changes nothing.
3. Press "Not usable": one job opens with the failed lines. Edit it, add a part, take it from stock, clock in and out, pass the re-check, press "Return unit to service": only now is the unit "Available".
4. Or run it (about 4 minutes each), after `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`: `node --import tsx --test test/postgres/returned-unit-check.test.ts`, and `returned-unit-repair`.
