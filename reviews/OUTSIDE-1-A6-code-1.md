Verdict: REVISE
fcb90395e70f3c6ec0cd7eaa2fc12c3dde25109b

First read of OUTSIDE-1-A6, from 9fd1701639 to fcb90395e7, with git only. Nothing was run. "Read" means read in the code, not measured.

In short: the engine is sound. I found no way for a file to reach a person or company that may not have it, no way for bytes to disappear while a row needs them, and no half press. Two musts, both about when the press stops, both in the same few lines of 0421. No new round over the whole piece is needed: read the cured lines only.

RULE ZERO: kept. The general button "makes a record from this one" is widened. No type, trade or page is known by name; the tests stand on made-up types (zibbet, quillon, gaffle).

## Musts

**1. The orchestrator's decision on files that were taken off is not in the code yet, and the one line the record names is not enough.**
- *The line.* `db/migrations/0421_button_files.sql` 104: `stopped := stopped OR move.stop;` stops for every reason, "off" too.
- *Why one line is not enough.* Lines 91 to 94 ask "closed" before "off". A file that was taken off and that the presser may not open (or whose place has another keeping time by now) is counted as "closed", and would go on stopping the press. The decision says a file taken off never does.
- *Cure.* Work out "is it off" once for each file on the record, before the reasons. Line 104 becomes: stop only if `move.stop` and the file is not off. The reason that is told may stay "closed" for somebody who may not open it.
- *And everywhere it is said* (all found by reading):
  - `packages/postgres-provider/src/docgen-files.ts` 180: the refusal lists all reasons and ends "Put that right". Leave the files taken off out of that list; `filesNotes` (line 194) stays as it is.
  - `packages/customization/src/button-files-draft.ts` 171 and the sentence after it: the approver reads "When one stays behind, nothing is made." Say that one that was taken off never stops it.
  - `apps/web/src/customize-button-files-form.ts` 30: take "it was taken off" out of the question; and the assistant's words for `whenLeft` in `packages/customization/src/ai-draft.ts` 883.
  - `test/postgres/button-files.test.ts` 103 to 120: with "stop" and one file taken off, the press goes through, that file does not go, and the notes say "Left behind: 1 file that was taken off". One more line: the same for a presser who may not open that type.
  - `test/unit/button-files.test.ts` 227 to 234 and the approver's words.
  - `test/evidence/OUTSIDE-1-A6.expected-red.json`: `a6-taken-off-file-goes` expects a press that is refused; it needs a new reason to turn red (the file stands on the new record). `a6-unchecked-is-silent` and `a6-stop-goes-on` name the same test and stay valid if its name does; if the name changes, so do they.
  - The record: lines 21, 22 and 30.
- *Do I see harm in the decision?* No. Somebody took the file off on purpose, with a reason; it stays readable in the list of changes, the press still says the number, and it does not go along. Stopping would be the harm: a record that ever lost one file could never use the button again.

**2. An upload that is over still stops the button, for up to a day, with a reason that is not true and that nobody can put right.**
- *How it happens.* Lines 77 to 84 count every `attach` upload of the last 24 hours that did not become a file of the record. Line 89 calls all of them "not checked yet", unless they were refused. Nothing ends such a row when the upload fails; it only runs out. So these count too:
  - one that passed the check but was never put on the record (no room in the place, the record or the design changed meanwhile, the page was closed);
  - one that was sent again and stands on the record: the first try still counts.
- *What a person sees.* "1 file that is not checked yet. Nothing was made. Put that right." No page shows that file, so there is nothing to put right. "Stop" is the start value, so this is the usual setting.
- *Cure, in the same place.* (a) Count only `scan_clean IS NULL` as not checked and `IS FALSE` as refused; leave out what passed and is not on the record, because it is not a file of the record. (b) Leave out an upload whose bytes (`digest`) already stand on that record in that place. (c) For the two that still stop, the refusal says that a file sent within the last day is meant, and that it passes by itself. (d) A test for (a) and for (b).
- *Weight.* Nobody meets it before the word `files` is opened. It is a must because the refusal tells something untrue, and because it is cheap now.
- *For the orchestrator:* a refused file is in the same position as one that was taken off: it never was on the record and nobody can cure it. The order lets it stop. I would let it be told and not stop, like "off". Your choice; the piece is right either way.

## Shoulds

1. **Ask "may open" before "not checked" and "refused".** Line 89 answers for uploads before line 91 asks the right. So somebody who may not open the files of that type is told that an upload is waiting or failed the check. Only a number, but it is news about files they have no right to. `WHEN opens IS NULL THEN 'closed'` as the first line.
2. **Erasing (piece E) must know the new link.** The design of E and 0413 on `packet/OUTSIDE-1-E1` look for "every link to that version" by `version_id`. A file taken along has its own `version_id`. Erasing a person's file on the first record would leave it on the second, and a hold on one would not hold the other. The bytes are safe; the erasing is what falls short. Limits, line 49, tells only half of it: add that E must follow `carried_from`, both ways and over several steps. Also put it in E2's order.
3. **No control for the changed line in `press_touched`.** The test is there ("not when a file was added since"). One control that leaves the condition out would show that the test sees it. Undo is a right; that is one of the five areas.
4. **The function's second wall has no test with another company.** Tested: a record that stands already, and a good press in a second company. Not tested: a call that names a record of the other company as source or as target. Two lines in the case at 326.
5. **The approver's words and pages outside.** If the place on the new record is one that a page outside shows, a file taken along is shown there. That is so for a file put there by hand too, and all of it is closed. Worth one sentence before either is opened.

## What was asked, answered

**1. Files reaching somebody who may not open them.**
- *Who may open it on the new record:* whoever may open files of that record type in that company. That can be more people than on the old record. The approver reads exactly that: "Who may open files there can then open it."
- *The presser:* must hold the right to open on the old type and to add on the new one, asked with the same functions as opening and adding by hand (`document_fields`, `document_file_policy`), at the active design, under the lock on the rights.
- *Signature, customer link, email:* they name a file by its `version_id`; the new row has its own. So no link, signature or mail reaches over to the new record, and no hold does. Papers made here (PDFs) never go.
- *A type kept to a person's own records:* cannot be named in such a button (`role-reads.ts` refuses it), so it does not come up. Linked records that the presser may not see are left out before files are asked for.
- *The function itself:* safe. Only the server's own login may call it; tenant and person come from the trusted session, not from the caller; both records must be of the named company; the new one must stand in the list of records made by this very transaction and company; `search_path` is fixed and every name is written with its schema; the right to call is taken from everybody else.

**2. What is told of files that stay behind.** Number and reason, never a name. "One you may not open" does not matter: the right is for a record type, not for one file, and the presser already sees the record. They learn that the record has files, not which or whose. The one spot that tells more is should 1.

**3. Two rows on the same bytes.** Nothing in the product deletes a row of `document_versions` or of `document_blobs`: both refuse it, and the daily clean-up empties only uploads that ran out. The row holds the bytes by a foreign key. Off and back are kept for each link, so each side stands alone; how long it is kept comes from the place it stands in. The store counts each link as a full file, under the same lock as an upload. For later erasing see should 2.

**4. All or none.**
- Files are linked in the transaction that makes the record and its lines; a refusal or an error takes all of it back.
- The same press again answers from its receipt; two at once wait for each other; the index `document_versions_carried_once` is a second wall.
- *Undo:* it cannot throw away a file somebody added since. Only a row with `carried_from` that nobody took off or put back is passed over, and such a row can only come from the press that made the record. An added file has none and stops the undo as before. Undo deletes no file in any case: it calls the record off.

**5. The functions changed in place.** It stops loudly when the old text is not there exactly once, also when the function is missing or there are two. `files` and `kind = files` are closed in the program (`STAFF_PARTS_CLOSED` and the list for sets) and in the database (both functions), alone and in a set, and `closed-in-sets.ts` walks them. There are controls for it.

**6. Older proofs.** `lastFunctionText` is not weaker: it reads what is live, and insists that each change fits exactly once. Only one older evidence file changed, A5's own control `a5-half-of-the-lines-stay`; it breaks the same thing. The two new entries in the list of controls that cannot be classified have their reasons. The CI file only moves tests between shards.

**7. The owner's list** is complete against the migration.

## For the join
- Batches 293 to 296 already hold numbers up to 0442, and A5 went in there as 0434. This migration must come after the last one that writes `staff_member_closed_part` or `staff_part_waits` whole (0441 there now). Placed before it, the closed word would be lost without a sound in the database; `closed-parts-in-sets` would show it.
- 0440 there changes `staff_part_waits` in place, in another written form, after its last whole text (0434). `lastFunctionText` reads only the form of this packet, so it would pass over that change. Teach it that form at the join, or those tests read an older text.
- Reader number 310 is taken there already. Number, pins and schema picture again.

## Not checked, because it needs a run
That tests are green and the ten controls red as the record says; that the migration goes through on the joined order; the times for a press; behaviour under real load; the six architecture tests that are red "for the sandbox alone".

## For the owner: what is new
- One new function, `carry_record_files`: links files to the record that the same press makes. Only the server's own login may call it.
- One new column, `carried_from`, with an index and two checks: which file this one was linked from.
- Three changed functions: "undo this press" passes over files that came with it; the two lists of what is closed in the real sign-in have one word more, `files`.
- No new login, role, right, table or setting, and no way outward. Nothing is opened.
