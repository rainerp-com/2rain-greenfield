Verdict: ACCEPT
df862c640469177f418cad26d1329b2b78d5a73b

Read: the difference 297ac02ac6..df862c6404, in the code; nothing was run. File meant: packages/postgres-provider/src/module-runtime-interpreter.ts.

## Musts
None.

## The two musts of the first read
**1. A changed link. Cured.** `startFromPlaces` (from 10772) asks the design (`mustHoldText`), no longer the column alone. On a saved record whose value follows a changed link, nothing or only blanks keeps the old text and says so. A record that held nothing goes on, as asked: the branch wants something in the field first, so 10775 cannot refuse it. With the next link the value follows again, because the note is not one of a person's choice.
Test: must-fill-later, on a text of the first day, one added in a second release and one on a line; to nothing, to blanks, and on to a good one; and an old empty record. Control `must-fill-later-link-keeps`: its text stands once; without the branch the new check refuses the fill, the second try writes the link alone, and the notes are missing. That is the difference it names.

**2. Left empty on purpose on a new record. Cured.** `refuseEmptiedText` now asks also for what stands in `leftEmpty` and not in the patch, on a new record only. A link in that list is no text and is passed over; a stage with a default of its own is not touched.
Test: the ticked box on the form and the same sent past it, and nothing stored. Control `must-fill-later-left-empty`: its text stands once; without the line the form saves, so it is not 422. The older control was moved to the new wording and still stands once.

## Corrections to my first read
- I wrote that the whole change of the link is refused. That was wrong: `fillingWhatMayChange` (10025) takes the refusal back and tries again, so the link did change, but values stayed behind without a word. The lane saw it and wrote it down rightly. The cure was still needed.
- I wrote that a company makes such a field in Customize. The record is right that it cannot today: the compiler refuses a must-be-filled field on a type in use without something to read where a row has none (compiler storage.ts 2636 to 2645), and no kind of change in Customize writes that. The case with blanks reaches every company. For a field added later the cure is a guard ahead of time.

## Does the cure bring anything new?
- No question to the database, no right, no page, no document type by name.
- The sentence may now end with the field's own note ("Nothing in ...", or that it is not shown to the reader). It is the note the record would have carried; it holds names of fields, never a value.
- Numbers, days and choices keep their old rule; the record files it.
- ci.yml: the same lines in another order, only the packing.

## Shoulds
None that needs a round.

## What I could not check
The 37 green files and the three red runs are taken from the record.

## For the joiner (packet/BATCH-296 at dc1056a0d1)
Only .github/workflows/ci.yml conflicts: run the packing script, never by hand. In the joined interpreter both helpers, the branch and both calls are there. Suite 219 then has three files (536 s estimated). Run must-fill, must-fill-later, logic-block-must-fill, link-start, link-set-later and unit steps-that-stay.
