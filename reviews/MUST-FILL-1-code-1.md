Verdict: REVISE
297ac02ac6f809458c801eddd296dc2b9216bc53

Read: the difference from 3916567b43. File meant below, unless another is named: packages/postgres-provider/src/module-runtime-interpreter.ts. Read in the code, nothing was run.

The check itself is right and stands in the right place: every insert and every change of a record by the general engine passes it (the nine writers were followed one by one), it is skipped only at the check of a release, and it asks nothing new of the database. Both musts come from one thing the lane did not look at: **a field that must be filled and was ADDED LATER to a type that already existed.** Its column stays loose for good (packages/compiler/src/storage.ts 875 and 3882: `nullable: ... || deferRequiredTightening`; the step `tightenNotNull` does nothing in module-storage-materializer.ts 1867). The code of the starts decides "must be filled" by the column (10557, 10690), the new check decides it by the design. For such a field the two disagree.

## Musts

**1. It refuses too much: a changed link stops, where today it goes through.**
Case: a company has its own type Order in use. Later it adds the text "Contact", must be filled, which starts from "Contact of Customer". An order holds "Ann", filled in by itself. Somebody changes the customer of that order to one without a contact. Today the customer changes. With this branch the whole change is refused with "“Contact” must be filled, but it would be left empty.", on a page where no contact can be typed and without saying where it comes from. The same for each line that starts from its record or its link: one such line refuses the change of the whole record.
Why: `startFromPlaces` 10690 finds the column loose, so `required` is false, 10772 is passed over and the field is set to null; `refillRecord` (11456) sends that through `prepare`, and `refuseEmptiedText` (13448) throws. For a field that was there from the first day the accepted rule of LINK-START-1 holds ("a changed link never stops at one value": it stays as it was and says so, 10772 to 10788).
The same refusal comes for EVERY must-be-filled text, also one of the first day, when the new customer's field holds only blanks: 10772 looks at null alone.
Smallest cure: in `startFromPlaces`, on a saved record whose link was changed (`prior && follows`), when what was found is nothing or only blanks, the field is one of `requiredTexts`, and it holds something now: take the branch that is there already (`staysFilled`). Do NOT simply make `required` true for these fields: then an old record that stands empty (`before === null`) would be refused at every change of its link, by 10775.
Test: a must-be-filled text added in a SECOND release to a type with records, then the link changed to a record with nothing, and to one with blanks; the old value stays, the link is changed. The present test makes all its types in one release and changes no link, so it cannot see this.

**2. It refuses too little: a new record is still saved without the text that must be filled.**
Case: the same field "Contact". On the form of a new order the person ticks "leave empty" (the box is offered for every text that starts from a link, apps/web/src/starting-value-words.ts `mayLeaveEmpty`, also for one that must be filled), or a caller sends `leftEmpty`. The order is saved with nothing in Contact.
Why: the create contract does not ask for a field that starts by itself (packages/compiler/src/projections.ts, `required: ... && !resolved`); `startFromPlaces` writes only the words "Left empty by a person" and no value; the column is loose, so the insert (18939) accepts it; and `refuseEmptiedText` walks only over what is IN the patch (13459), where the field is missing. A field of the first day is refused here in words ("It was left empty, and this must be filled in").
Smallest cure: on a new record the check also asks for every field in `input.leftEmpty` that is not in the patch. (Walking over all must-be-filled texts of the type would do too, but then without columns with a declared default, such as the stage, as 18940 does.)
Test: one with `leftEmpty` on that later field; add it to the control's list.

## Shoulds
- The sentence names the source only when the source held blanks. When the source is truly empty on a loose column (a new record), the person reads only "must be filled, but it would be left empty". The words are at hand in the field's own note (`found.basis`, "Nothing in ..."); say them if it costs one line.
- The record says "Not hurt: a field the write does not change, or that held nothing before". Add the field that was made later, once must 1 is cured: it is the case a company in use really meets.
- A blank first place never lets the next place be asked (`readPlaces` skips only an empty text). Not of this order; one line in "Filed".

## Looked at and found right
- Ways in: form, list row, action with a value to enter, step on another record, opened record, row of a file, several at once, filled and template lines, copy, button, parts of a set, approved change, company code and assistant all end in `prepareMutationBody`. A changed link goes round it, and what follows from it comes back through it. An archive that merges two records changes no text.
- Old records: a field that held nothing before is passed over (null, '' and blanks alike), so a change of another field, a step, billing, paying, booking and voiding go on. No program of ours was found that empties such a text by a change. A record the program makes was refused with a blank text before this branch already, so billing work or an order changes nothing here.
- Formula: true as the record says; the compiler refuses a formula on a must-be-filled field (line-totals.ts) and Customize makes the field optional and tells it (apply/derived-value.ts 197). No cure is needed; the brief's point 1 falls away.
- The refusal is thrown inside the write, so all of it is taken back; a step that may be passed over goes on without it, as with other rules. The sentence is known to the page, the opened record, the linked step and the file; it holds labels only.
- RULE ZERO: held; no type, page or field is known by name.
- Control: its text stands once, also in the joined tree; without the check each named part fails for the reason given.
- ci.yml: the same test files and the same suite numbers in another order, nothing else; only the packing.

## What I could not check
- I followed the engine's own writers to the check one by one. That company code, the assistant and the outside door reach them only through the ordinary operations I took from the structure (no other writer of these tables was found by search); I did not walk each door from its page.
- The 82 green files, the red run of the control and the times (10.0 against 9.6 s): taken from the record. Of 1691 PostgreSQL files the rest was not run by the lane; one that empties a must-be-filled text by a change on purpose would show only in the full run.
- Records that the stock, posting and payment engines write by their own statements do not pass this check. They take their texts through checks of their own; I did not read those.

## For the joiner (packet/BATCH-296 at 980cae4972)
- LOGIC-MUST-1 is in the batch already. One conflict only: .github/workflows/ci.yml; take the batch's and run the packing script, never by hand. The interpreter, plain-refusals.ts and refusal-words.ts join by themselves; I looked at the joined interpreter: both calls and the set of texts are there once.
- Suite 819 then has four files (640 s estimated), below others of the batch.
- The batch adds no new writer of records beside the check.
- Run at the join: must-fill, logic-block-must-fill, link-start, starting-values, link-set-later files, unit steps-that-stay. No migration, no reader, nothing for the owner's list.
