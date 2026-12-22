Verdict: ACCEPT
650485b10d0c8dfd614879bafc07ee1530d19e3f

Round 2. Range read: a970f63e3..650485b10 (fix 666cb83f3, test 11f587fbd, two record commits). Round 1 accepted 0a53ade7c. By reading only: no test, compiler or database was run. No migration, grant, permission, role or Critical-list file is in the diff.

## Blocking defects

None found.

## The three fixes asked for

1. **The unit is named, and it is the right one.** Closed.
   - `line-stock-draft.ts` writes the item's base unit and the line's stock quantity on every slip line. The box and the table now read that same item field, and the same quantity field, through the person's own queries.
   - Entered units: the bound quantity is the converted one. 2 packs of 4 show "8 EA"; the slip stores 8 EA and posts -8 EA. The new assertion in `entered-units-posting.test.ts` stands in the same test as the slip and the movement, so it checks the shown unit against the posted one.
   - A line that names another unit (10 BOX of an item counted in EA) shows no unit, and Take refuses the line. The two comparisons agree.
   - An old slip cannot be in another unit than today's: the base unit cannot change after the first movement (`inventory-posting-service.ts:11696`).
2. **The sentences are true.** Closed. The approver reads that Take offers what is owed and the person chooses how much per line. This holds for every design that can declare Take: the only start is the button, and the one generated action has one step, no rows and no declared inputs, which is what the boxes require. No other Customize block was found that edits that action or puts the Take step in another one (linked steps attach only to state moves). With a per-slip limit, the limit sentence still stands before it. The form's "blank" sentence and the sentence for a person who may not see the figures are right too.
3. **The control is genuine.** Closed. `typed-quantity-sent` drops the list for every real Take (the changed condition is true only for an empty list, which the page has already refused). A typed 2 then makes a slip of 7 and 4, and the named assertion fails on exactly that. The `original` text occurs once. Reading on, the later parts of that test should still pass under the mutation, so no undeclared break is expected.

## The other points to look at

- **Stored designs and releases.** Only text made at review time changed. No authored definition, generated action, schema or compiled projection is touched, so stored designs replay to the same bytes. Activation compares the stored digests of approval and preparation.
- **A person who may not see the figures.** The two new facts come from rows the same read already fetched with that person's rights. If the item or a slip cannot be read, the whole table is still "Not shown to you". If only the base unit is unreadable, no unit is shown. The new half sentence about a limit is the same for everybody and tells nothing about the record.
- **No figure changed.** `stocked`, ordered, taken, put back, owed and next are computed as before; the unit is words only and is never sent to the server.
- **Generic.** No industry word, no new setting; the AI drafter and a person draft the same thing.

## Non-blocking notes

1. In a review that is prepared but not yet approved when this version is installed, a staff approval compares the stored text with the newly rendered one and refuses (`REVIEWED_DIFF_MISMATCH`) if the design adds lines that take stock. It fails closed. Preparing again may not clear it: a waiting upgrade review is handed back as it was stored (`customization-service.ts`, OWNER-SEAT-3 lookup), and I did not trace the way out. Any change of a review sentence does this, not only this one. Finish or withdraw waiting reviews before installing.
2. If the line's own unit field were not returned to a person, `readable` gives null, the same as "the line names no unit", and the base unit is shown: "10 EA" for a line of 10 BOX. Nothing wrong can be taken, because Take refuses the line. I found no way to reach it today (only totals are ever withheld by name). An empty text in the unit field reads the same way, while Take treats it as another unit and refuses. Telling the cases apart would make the comment in `line-stock.ts` exactly true.
3. "At most 8 per slip" and the refusals "only 10 is left to take" still name no unit. The limit is counted in the stock unit, also on a line entered in packs. The box label already says EA, so this is wording only.
4. The approver is not told that a person who may not see the figures takes everything still owed. That person is told so on the page.
5. Notes 3 to 8 of round 1 are open, as the record says.

## Controls

A script checked the 159 controls that aim at a file this range touched, or at `surface-composition.ts`: every `original` occurs exactly once. None was weakened. The changed tests only gain the unit or the new wording.

## Join notes

- `git merge-tree` reports no conflict with BATCH-253 (it is an ancestor of the base) or THREE-IN-ONE-1, but one loud break by meaning: `three-in-one-distribution.test.ts:203` on `packet/THREE-IN-ONE-1` looks for the box "`${left} left to take`" and must say "`${left} EA left to take`" (or the item's own base unit).
- BILL-TAKEN-1: the order table now has Unit as its second column. With "Billed by button" it has seven columns, not six. Its conflicts with this branch come from the older base, not from this fix.
- Any test on another branch that quotes "prepares a slip from every line with a stocked item" must take the new sentence.

## Not verified

- Nothing was run. The gate counts, and the red run of the new control, are the record's own claims. The fix has had no full CI run; the record says so.
- How the wider table looks on a phone.
