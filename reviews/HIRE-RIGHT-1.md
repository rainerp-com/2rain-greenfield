Verdict: REVISE
ff70f5d7a7e3e09df4e6bb0d5147c2e449fc99e8

# HIRE-RIGHT-1, code review round 1

Read only: no test, no database. The findings are from the text of the code, not from a run.
The late hand-over, the booking for later and the rent hold. Two holes are left in cure 4 (the record's dates and its booking).

## Blockers

**B1. Two people at once: the dates of the record still part from its booking.**
`packages/postgres-provider/src/booked-dates.ts:3-9` and the head of `0272_hire_right.sql` (point 4) say the booked hours are asked "under the record's own row lock". The ordinary edit does not hold that lock.
- `prepareMutationBody` reads the row with `lock = bindings.length > 0` (`module-runtime-interpreter.ts`, the `prior = lockedPrior ?? loadRawRecord(..., bindings.length > 0, ...)` read). It is `FOR UPDATE` only when a validation rule watches a patched field, or the record has a quantity entry, a derived or resolved value or a calculation block.
- `bookedDateRefusal` is asked after that read, the UPDATE comes later, and a Hold does not raise the record's revision.
- Example: hire at revision 5, 1 to 4 June, nothing booked, no rule on its dates. Anna saves "Ends at" 9 June; her write reads revision 5 without a lock and finds no booking. Ben's Hold locks the row, sees revision 5, books 1 to 4 June and commits. Anna's `UPDATE ... WHERE revision = 5` waits for Ben, still matches, and saves. The hire says 9 June, the booking 4 June, and Cedar may book the pump from 7 June. That is S18 again, silently.
- Cure: when the patch has a date a role takes its hours from, read the row `FOR UPDATE` (own row, before any header) before asking for the hours. Test: a Hold committed between the read and the UPDATE of an edit, on a record type without a rule on its dates; and a control that takes the lock away.

**B2. One person, one after the other: edit the dates of a lapsed booking, then hand over late.**
`booking_record_hours` (0272, last function) counts only hold, confirmed and in use. A booking the clock made "no show" is not counted, so its dates are free; this packet now offers Hand over on exactly that booking (`booking-task.ts`, `bookingsFor`), and `start` never compares the dates.
- Example: hire and booking 1 to 4 June. On 5 June another Hold settles it as "no show". The clerk types the end as 9 June: saved. Then Hand over for 1 June, 15:00: accepted. The booking is in use for 1 to 4 June, the hire says 9 June, and Cedar's booking from 7 June stands. The packet's own list says "The dates of a record and its booking part" may not happen.
- Changing the dates to hold again after a real no-show must stay possible. So the late hand-over is the place: refuse it in words while the record's dates are not the booking's ("set the dates back to ... first"), decided under the row lock, and test it.

## Checked and held
- **Stale revision** (`booking_apply`): only `start`, only from `noShow`, only one step behind, and only when that step is `markNoShow` from `confirmed`. A person's own "no show" writes another operation name, so it stays closed. Two presses at once: the second meets `inUse` and is refused as stale.
- **Second hire of the same unit:** `booking_check_handover` and `booking_check_use` (0088) are unchanged. They look at real use from the typed time to now, and at every hold and booking of others after the agreed end.
- **In repair:** the exemption in `booking_guard_fixed_unit` needs state hold or confirmed and a start after now. Every hand-over, also from `noShow`, an exchange of a unit that is out and an import in use still meet `booking_require_unblocked`. An unreadable status still blocks. Kinds and pools are left out.
- **Newest text:** all six restated functions differ from their newest earlier body only in the marked lines (0254, 0131, 0131, 0254, 0131, 0139).
- **Rights:** no new right for a person. `booking_record_hours` is granted to the module runtime only and is bound to the trusted tenant.
- **Void:** the new check refuses only what the old two checks refused too (same sum of the ledger); only the words are new. No issued invoice is written.
- **Controls:** each original text of the 14 changed manifests stands exactly once at the head; the reasons of the twelve new ones fit their tests by reading.

## By hand
1. Agreed day -4 to -3, 90.00 a day, typed on day 0 for day -4 15:00, back day -3 15:00: one day, 90.00; a second bill run adds nothing.
2. The same, back day -2 15:00, after the agreed end: two days, 180.00, from the typed time and not from the press.
3. S10: 350.00 x 8.5 / 7 = 425.00. Pro rata by the plan's own word; right to leave.

## Small points
- `passingStates` drops a stage with any action into an end stage. A shop with "In repair -> Written off" can never choose "in repair" for later, so cure 3 does not reach it. The other way round, a "Lost" whose only way out is "Found" is offered, against ruling 1. Say both in the record; the hand-over is refused either way.
- `dependentsSentence` names the other record type without asking whether this person may read it (`resourceLabel` looks at the release, not at rights). The design promised that.
- A late hand-over of units booked together (a group) is not offered on the page (`f.group_id IS NULL`). Say so in the record.
- The test for shipped yes/no rules only shows that the base has no formula rules. The ruling asks for the list in the record.
- S29 (closing the hire of a lost unit) is still "TODAY WRONG". The brief leaves it out, so this is right, but nobody should report it as cured.

## For the join
- `booking_apply`, `platform.booking_owner_live`: by hand with PAUSE-RENT-1 and HIRE-CORRECT-1.
- `booking_guard_fixed_unit`: by hand with HIRE-CORRECT-1 (its `OLD.state<>'returned'` and this packet's exemption must both stand).
- `booking_linked_state`: by hand with DELIVER-UNIT-1.
- `booking_fulfil` is not restated here, but PAUSE-RENT-1 and HIRE-CORRECT-1 both restate it: its `start` from `noShow` must survive.
- `booking_availability`, `booking_block_operand`: only this packet, of these four.
- All four packets have a migration 0272: renumber, and restate in the order they run. Controls that name 0272 follow the last body.
- "Change dates" of HIRE-CORRECT-1 writes the record through its ordinary edit, which now meets `bookedDateRefusal`: the booking must be changed first, in the same transaction. Then the sentences "cancel, change, hold again" must name Change dates.
- Reader 215: check that it is still free.
