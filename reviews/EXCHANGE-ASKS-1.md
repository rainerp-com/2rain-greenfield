Verdict: ACCEPT
30190d8201b4c3c38db4a0e60b9b101375709c62

Second read, only `git diff e18a51c96a 30190d8201` and the record; by reading, no test was run. No blocking point. The first read stands below.

## B1 is cured
- **Both lookups.** `Tables.entity` (`packages/postgres-provider/src/opened-records.ts:70`) no longer asks for a company column, so the booked type is read at 921 and at 791 (lines copied through it), and `Tables.row` (106) gives no company for a shared type. Lines that belong to a shared type are read as well (809). The choice is still offered; nothing is refused instead.
- **Every case.** Before the hand-over it returns "nothing" as meant; after it the record is written; the undo passes the same line. The older Return that opens a record (GREEN-TAG-1) goes through the same line and is mended too.
- **Right company.** The company of the new record and its lines comes only from the record of the step (964, 1028, 1042), which the compiler requires to belong to one; without it the whole step is refused.
- **Nothing of another company.** A shared type cannot link to a type that belongs to a company (`packages/compiler/src/conformance.ts`, `resolveLegalEntityRelationSemantics`), so a copy from a shared unit cannot carry one. Lines that belong to a company are still filtered by it. The reads of "who has it" use the same lookup, but a type that can be held must belong to a company (`linked-step-admission.ts:220`), so nothing new opens there.
- **The test proves it.** `test/postgres/exchange-asks-shared.test.ts`: shared units and kinds, another kind refused, exchange before and after the hand-over with the name copied, the undo with both trips, the Return. Without the cure the first exchange already throws at the old line 919, so it is red.

## What else changed
No other product code, and no migration. Test helpers (one reader moved out, unchanged), the new suite in `package.json`, the matrix and the CI shards, the language decision file, two of the assistant's pins, the record.

## Filed (no round)
- The new test has one company; it does not assert the company of the written record. The code leaves no other source for it.
- The record still has `@@GATES@@` where the gates go: fill in before CODE FINAL.

## At the join, beside the list below
Run `exchange-asks-shared` too. Its suite number 598 is provisional like the others.

---

# First read (verdict then: REVISE, at e18a51c96a667811c7a83083fd0c58f0244d596e)

Code review by reading only; no test was run. Read against 610cd3762 with RECORD-FOLLOWS-2 eade228d1 merged. The branch has since moved to aab41272e, which changes only the record and `test/fixtures/company-rule-pins.json`.

One blocking point with a small cure. Everything else asked for holds.

## Blocking

**B1. With "written down" chosen, no exchange is possible when the units are a type that all companies share.**
- Where: `packages/postgres-provider/src/opened-records.ts:919`, `tables.entity(entities.booked)`. `Tables.entity` (line 70) throws a plain `Error('opened record storage is missing ...')` for a type without a company column. `Tables.row` (line 104) also selects that column.
- Scenario: a company makes its unit type shared by all its companies and books it on an order. Customize offers this: `bookableResourceTargets` (`packages/customization/src/booking-slot.ts:458`) lists every type, and only the owner of the booking must belong to one company. The company chooses "An exchange is written down as ...". `openedRecordProblem` (`packages/canonical-model/src/opened-record.ts:256`) checks the record made and the record of the step, not the booked type, so the design is approved. At the yes, line 919 throws before the "nothing came back" return (line 953). So every exchange of that role fails, before and after the hand-over, with a fault that has no sentence, although the design was accepted. Everything is rolled back: no wrong stock, booking or money.
- e18a51c96 cured the same thing for the kind only (`linkedBy`).
- Cure: look the booked type up without asking for a company column, as `linkedBy` does, and let the read of its cells not select that column. The company keeps coming from the step's own record. Add one database test with shared units: an exchange before and after the hand-over, with one value copied from the unit. The other cure, refusing the choice in words in Customize and in the compiler, is also enough.
- Same lookup, same cure: line 789 (lines copied through the booked record; there check 784 and 807 as well, where the lines themselves belong to a shared type).
- The line is older than this packet (GREEN-TAG-1, a Return that opens a record); the same cure mends both. It blocks here because this packet puts the exchange itself behind it.

## What holds
1. **Same kind.** Compared in the database inside `booking_fulfil`, after `booking_apply` holds both unit rows. A kind changed at the same moment waits. A unit without a kind is refused. A kind in use can be neither archived nor merged away. The comparison itself works for shared units.
2. **Doors.** Every exchange goes through `booking_apply`. Kits, sets and linked steps have no exchange. The assistant, and a workflow with followers, are refused in words where they cannot do it; none skips silently.
3. **Written record.** One transaction. Its identity comes from the key of the press, so a double press or retry gives the first answer. The undo finds the record by that identity, both units and its stage; one that moved on or was archived stays, and a new one is written.
4. **Stock, days, rent, "bill again".** That code is untouched. The trial leaves no approval behind.
5. **Migration 0328.** Each of the five functions is its newest text plus only this packet's lines. Owner, search_path, grants and company separation are unchanged.
6. **Rights.** Without the right to add the record, or to press the action that calls it off, the whole exchange is refused in words. Kinds are named only to who may read them.
7. **Old designs.** `asks` and its reader appear only when chosen. The new choices are closed in the database and in the staff list.
8. No industry word or rule in the code.
9. Tests cover kind, reason, double and simultaneous press, undo and an exchange already carried out. None uses shared units (B1).

## Filed (no round)
- **Lock order.** A followed exchange takes the row of the unit that goes out before that unit's diary; a Hold takes the diary first. The two together can deadlock: one is rolled back and tried again, then told it is busy. No wrong data. Better: both diaries together, in key order, before the company.
- A type that is also the follow-up of a due rule: with one still open, the exchange points at that one and writes none of its own.
- A required text filled by the reason, while no reason must be typed: a blank reason refuses the exchange only at the yes.
- The assistant can never make an exchange that is written down, also not before the hand-over. It says so.
- No break-it control for "written once" and for the undo; there are tests.
- The long-run company writes no exchange down, so an unchanged bill beside a written record is not proven separately.

## At the join
- **Numbers.** BATCH-275 holds migrations up to 0333: take the next free one. Reader 241 is taken there (up to 244), and LOST-UNIT-2 uses 240 and 241: renumber, with the reader rungs.
- **`staff_member_closed_part`, `staff_part_waits`:** BATCH-275 restates both, last in 0332. Start from that text and add this packet's `asks` row and its `exists`. LOST-UNIT-2 restates `staff_member_closed_part` too: one last text with every row.
- **LOST-UNIT-2** (read at d1338cc3d2) also restates `booking_fulfil`, `booking_owner_live` and `booking_linked_state`. The lines do not overlap, but the later migration replaces the earlier one whole. Whichever comes second starts from the other's text. Keep from here: `PERFORM booking_exchange_asks` in the exchange, `exchangeReasons`, `exchanges`. Keep from there: the losses in `correctActuals`, `unitLost`, `lost`, `losses`, `loss`.
- **Together with LOST-UNIT-2, one test:** an exchange on a booking with a reported loss, and the undo of an exchange after a loss, with the record written down.
- Text conflicts to expect with LOST-UNIT-2: `apps/web/src/booking-task.ts`, `booking-binding-schema.ts`, `staff-review-kinds.ts`. With BATCH-275: the `proof3` helpers and test, `record-pairs-booked.test.ts`.
- Make again: `db/schema.snapshot.json`, the CI shards, `test/helpers/staff-kind-fields.json`, `test/fixtures/company-rule-pins.json`.
- **Run:** exchange-asks, exchange-asks-page, both exchange-asks unit files, proof3-long-run, record-pairs, record-pairs-booked, the unit exchange and hire date and correction tests, the lost-unit tests, the staff closed-part tests, the snapshot check. Expected-red: EXCHANGE-ASKS-1, BOOKING-1, HIRE-CORRECT-1, PAUSE-RENT-1, RECORD-FOLLOWS-2.
