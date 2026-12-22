Verdict: ACCEPT
12dd5eaa59cb6072bb2bde87a5f83f9a54525153

Independent review, round 1. Read only, nothing run against a database. Base BATCH-254 `27350d567`.
Covers LOT-SERIAL-2, LOT-SERIAL-1 `e8e7635ba` and STOCK-DIMENSIONS-1 `30fefa8d1`.
ACCEPT is about the code. The record still says CONTROLS_PLACEHOLDER and GATES_PLACEHOLDER: no control or suite
result was available to me, so the batch must not merge before those are filled with green runs of the final tip.

## Blocking defects
None. I found no silent defect of medium or higher severity.

## Fix owed, please do before the join (loud, but the words are untrue)
1. `packages/postgres-provider/src/inventory-write-invariants.ts:122-150` with `stock-tracking-screens.ts:52` and
   `canonical-model/src/stock-tracking.ts:41`. Any live record with a link to the item counts as "stock history",
   not only stock lines. That includes an owner-built order or quote line, a bookable unit, and a Unit conversion
   that names the item (`apply/entered-units.ts:110`).
   Example: Paint has never moved. The owner adds "1 case = 24 each" for Paint, or quotes it once on an own-built
   quote. Now Tracking is refused, the item page says "This item already has stock history ... make a new item", and
   the settings page says "only an item that has never moved can be given a number". All untrue for Paint. The
   refusal sentence names movements, holds, stock documents and counts, none of which exist. The record's row 4
   ("an order line does not count, and the words say so") is true only for the built-in order line.
   Expected: count only links from stock documents (lines of a declared stock document, count lines, transaction
   lines), or keep the rule and say the real reason ("a record already names this item: Unit conversion ...").
   Test: an item with only a Unit conversion, and one with only an owner-built order line, can still be set to
   By batch; an item on a drafted stock slip line cannot.

2. `packages/postgres-provider/src/stock-numbers-read.ts:227` reads only the first 500 numbers at a place (`LIMIT 500`)
   and nobody is told. With 600 serials of one item at the yard, shipping number 550 is refused with "Number ... is
   not on hand here", which is false, and Take says "the first 100 of 500". Take also gives a box to the first 100
   only (`take-quantities.ts:28`), so piece 101 cannot be taken there until earlier ones leave. No page reaches them.
   Expected: look up the typed numbers themselves, say the true total, and let a person type a number not listed.
   Test: 501 serials at one place; the last one can be shipped and taken.

## What was checked and held
- **Migration 0237** creates only new functions and one table; it replaces no existing function, so no live body can
  have lost a clause. One-way by trigger (update, delete, truncate), no runtime right on the table, search_path
  pinned, PUBLIC revoked. The old `stock_tracking_enable` permission is gone and nothing replaces it.
- **Who can press**: the active person whose environment-wide role is `staff-owner` itself. A copied role has another
  key, an AI employee is refused, no operation exists, so the assistant, an import and the API cannot reach it. The
  page says it is for good before the press; a second press changes nothing; a closed or foreign company is refused.
- **One number, one place**: all checks run in the kernel under the item row lock. Received twice, sold twice, held
  twice, held by another order, counted at a second place, returned under another number, a transfer half done, and
  two people at once are all refused. Returns take the number of the movement they undo; a booked unit comes back
  under the stored hand-over's number, even if its name was changed while it was out.
- **Lots and units**: part quantities add up or refuse; a serial moves exactly 1; half a case that does not divide
  refuses; numbered stock never goes below zero whatever the company setting.
- **Unchanged stock**: a movement without a number keeps v1 stamps and the same reviewed line facts. An upgrade test
  compares movements, balances and cost before and after.
- **Cost**: rounding is once per stock document, so splitting a row into numbers leaves its total the same.
- **Trace**: each company is gated by the reader's own right to its movements; each named record is read through its
  own label read, otherwise "a record you cannot open".
- **LOT-SERIAL-1 round 2**: follow-ups 1 to 8 and 10 are done. 9 (test wording) was not checked line by line.
- **STOCK-DIMENSIONS-1**: sound. A slip can read only the converted quantity and the item's own unit. Its named defect
  stands: the first activation that adds the Unit conversion list fails until its permissions are given. Until
  ENTERED-UNITS-ACTIVATION-1 lands an owner cannot turn on selling units, so do not announce it as usable.

## Notes, not blocking
3. Tracking belongs to the item, which all companies share. Once A turns the switch on and an item is followed,
   company B with its switch off cannot move that item at all. Refused in words, but the settings page does not say it.
4. `stock-numbers-read.ts:247` leaves out holds in state consumed whose goods came back by a correction, which the
   kernel does count: the form can offer a number the kernel then refuses.
5. A lot whose own number contains "=" (`A=12`, quantity 12) is read as lot A, quantity 12.
6. A receipt line split into serials gives one receipt line each, and a bill line for each rounds alone: 3 at 1.335
   bill as 4.02 against 4.01 received. Refused, not silent.
7. "On hand now" on the trace groups by place name, so two places the reader cannot open are shown as one.
8. Linking a booked unit again always adds the number field, so it counts as a changed link and is refused while a
   unit is out. The preview says so.
9. An owner's own Item field called "Tracking" clashes with the supplied one. The record says so; the starter apps
   should be looked at for it.
10. Designs and documents approved before this packet but not finished (saved linked receipt, reviewed slip) no longer
   match and must be prepared again. Fails safe; the record does not say it.
11. "Put back part" of an owner slip, a customer's return page and numbers on a step's hold have no screen. Named.

## Tests and controls
- All 29 controls (12, 16 and 1) match their source exactly once and remove the protection they name. The older ones
  that were re-pointed (BOM-6a, SALE-FULFILLMENT, STOCK-COUNTS-2, STOCK-COUNTS-fixes) still remove the same thing.
- Older tests are not loosened. `withoutNumberInputs` / `withoutLineNumbers` measure an older reader rung on a design
  without the new fields, and the new rung is asserted beside them in three of those files.
- Weak: `test/postgres/stock-tracking-units.test.ts:195` accepts any refusal ("not refused"). It should name the code.
- Missing: a unit renamed while it is out comes back under its old number. The code does it; no test proves it.

## Join notes
- **Migration number**: BATCH-256 (`fc0d84c8e`) already holds 0237 to 0242, and 0242 IS BOOKED-STOCK-1. This one becomes
  0243 or the next free. "0237" also stands in `inventory-posting-service.ts:5135`, `stock-tracking-switch.ts:7`, ADR-0016,
  `posting-kernel-guarantees.md`, both records and the first two controls of LOT-SERIAL-2 (file path).
- **Reader rungs**: 147 and 148 are taken in BATCH-256 (LAYOUT_FILL, DOCGEN_PRICED), used to 152. Both must become 153 or
  later. RETURN-PART-2 (147) and SUPPLIER-CREDIT-1 (147, 148) want the same numbers.
- **`stock_movement_complete`**: restated by BOOKED-STOCK-1 (0242) and MERGE-RECORDS-1 (0238), NOT by this packet, so there
  is no body to merge here. Those two must be merged with each other.
- **BOOKED-STOCK-1, the one that matters most.** It keeps back a COUNT for each item and place. With serials D-1 and D-2
  at the yard and D-2 booked, selling D-2 leaves one drill, the count is satisfied, and the booked drill is gone; the
  hand-over then refuses in front of the customer. The join needs: a booked unit of a followed item keeps ITS number.
  Tests: sale, slip, transfer, hold and count of D-2 while booked are refused by name; D-1 still sells; after cancel or
  return D-2 is free again; an item without tracking behaves as in 0242. The choose-numbers list must leave D-2 out.
- **RETURN-PART-2**: conflicts in `document-stock.ts`, `document-stock-executor.ts`, `line-stock-draft.ts` (three
  layers), `take-quantities.ts`, `surface-composition.ts`, `customize-screen.ts`. Restates `inventory_part_return_matches`
  and `stock_return_within_issue`; neither knows a number. Tests: two serials on one line, one put back, to another
  place, under the right number; the review row shows the number; the same serial cannot come back twice.
- **SUPPLIER-CREDIT-1**: conflicts in `document-stock.ts`, `inventory-document-posting.ts`, `document-posting-engines.ts`,
  `reader-rungs.ts`, the schema snapshot and two booking fixtures. Its send back and take back must read the number from
  the movement they undo. Tests: send S-3 back, then take it back, both under S-3; sending back a serial already sold
  is refused.
- **MERGE-RECORDS-1**: conflicts in `inventory-posting-service.ts`. `postMerge` lines carry no number, so a followed item's
  merge with stock is refused by the kernel. Fails safe, but say it in words before the review, or carry numbers. Tests:
  different Tracking refuses; both items holding serial S-1 refuses; two items without tracking merge as before.
- **BILL-TAKEN-1**: claims are for each slip line, and several numbers now make several slip lines. Test: one line of 3
  taken as three serials bills 3 once, same amount as one row of 3; one put back lowers it by 1.
- Everywhere: `package.json`, `ci.yml`, `reachability-producers.ts`, `expected-red-live-target.test.ts` (counts), release
  files. `tenant-completeness` 317 counts one new table here. With BATCH-256 also `composition-root.ts`,
  `composed-application-runtime.ts`, `component-registry.ts`, `surface-runtime.ts`. Keep `INVENTORY_WRITE_INVARIANTS`
  passed at every place that builds a runtime.

## Not verified
No test, control, typecheck or database run; no timing claim (4.6 ms to 0.03 ms). Release files and the schema snapshot
were not recomputed. The join tests above are read from the branches, not tried.
