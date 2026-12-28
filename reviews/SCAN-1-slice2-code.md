Verdict: REVISE
7b16fb0307d0ae7471120c453f2025f35e876129

Code review of SCAN-1 slice 2, `git diff 50d2786ef 7b16fb030`. Read only, git reads only: nothing was run, so both blocking cases below are worked out from the code and not seen in a browser. Both are small to cure.

## Blocking

**1. A scan while a pop-up stands over the form throws away what was typed in the lines and locks them.**
- Where: `apps/web/src/scan-client.ts:97` (`placesFor` looks at the whole page, also behind an open pop-up) and `:120-141` (`countLine` puts the server's lines in the page whatever the answer was). Server: `document-editor.ts:3820` (what was typed is not taken over while a create is open), `:3961` (409, "paused"), then every line is drawn `frozen`.
- Case: order 1042 has line 1, brass hinge, 5, saved. Dana opens it for editing and types 12 over the 5, not saved. In the customer box she presses "create new"; the pop-up opens in place. That request sends only its own field, so the 12 is in the browser alone. With the cursor in the pop-up's Name box she scans a hinge.
  - The hinge has a place (the lines behind the pop-up), so the text box does not keep the scan and `countLine` runs.
  - The server answers 409 with the lines as it knows them: 5, all boxes disabled, no "Add line". The script does not look at the status and replaces the lines. `typed` (line 132) keeps only what changed during the request, so the 12 is gone.
  - She finishes the pop-up. That answer replaces only the customer box and the pop-up, so the lines stay locked. Save sends no line boxes, the draft still has 5, and the order is saved with 5. The one sentence about it stands behind the pop-up and says "The order is kept as it was".
- Tried to disprove: the opening request does not raise the draft version, so the scan is not stopped as a conflict; no place in `run`, `placesFor` or `countLine` asks for an open pop-up; `openCreateTask` takes over only the quantity of the line it was opened from. The create pop-up is on the order forms (`packages/domain/src/app/order-entry.ts:112, 170`).
- Cure: while a pop-up is open, look for places inside it only. And in `countLine`, replace the lines only when the answer is the draft in an editable state; otherwise leave the page alone and say that nothing was counted. Test by clicking: type a quantity, open the pop-up, scan, finish, save: the typed quantity is saved.

**2. A scan counts on a box that is locked on a saved line, says the new number, and Save leaves it out without a word.**
- Where: `document-editor.ts:2546` (`countedBox`) and `:2624`. It leaves out calculated fields only. The page itself draws the box locked through `shape().readOnly(field, saved)` (`:3128`), and `editorFieldsToSave` (`:5119`) drops the same field from the save.
- Case: a company makes "Crates" with lines, a kettle and "How many", and sets "How many" as fixed once the record is created (Customize, `createOnly`; any field of its own). Crate 7 is saved with red kettle, 3. Somebody opens it, scans the red kettle and reads "Red kettle: line 1, How many 4." The locked box shows 4. Save says nothing, and the crate still has 3. A fourth kettle is in the crate and in no count.
- The same with a number kept from the person's role (`unseenIn`, `:327`): the row has no value, so the scan says "How many 1" on a line that has 5, and the save drops it.
- Cure: before counting, ask for this line whether the box may be changed (`readOnly(box, line.record !== null)` and `unseenIn(line, box)`). If not, do not count on it: say so, as for a line with its own number, or start a new line. Test: a made-up type whose quantity is fixed at creation, saved, scanned again.

## The three cures of slice 1
1. **Code on an archived or merged record: done.** `onRemoved` stands on take off and move only; `offered` filters every other button; add, make and move TO such a record are refused in the gateway (`live`). Tested archived by clicking and on PostgreSQL, and merged after stock moved on PostgreSQL. The case "on a record of another company, not told" has no new test beside these; the code is right (`record_code_find` compares the company, then the record is read as the person).
2. **A test for each right check: done.** make, remove, standing and codes_of each have a refused call, the same call allowed, and a control that can go red. The race of a shared and an own record holds both connections open.
3. **A failed read is said: code done, test missing.** Only a refusal by a right is passed over (`named-records.ts:167, 206`), and page and script say that they could not look. But `test/unit/named-records.test.ts` makes only `codes.find` fail, which was already thrown on at 50d2786ef, with no query in its view: it is green on the old code too. No test drives the two changed places, or `SCAN_NOT_READ` on a page, though `message-catalog.spec.ts` says this unit test does. Add one read that fails with a lost connection, and one refused by policy.

## New grants, migrations, rights
None new. 0393 is changed in place: `record_code_add` and `record_code_standing` also refuse a code whose trimmed text is under three signs. The other six functions, their checks, the eight EXECUTE grants, the table and its row security are as in slice 1. The snapshot changes in those two definitions only. No role, permission or table grant.

## What I tried and could not break
- **Who is told what.** The answer to `?scanned=` is read as the person, in the company of the page; another company's code, a hidden record and an unknown code give the same empty list.
- **What a box may hold.** `take:` and `scan:` skip the "was offered" check, but both read the record again through the field's own read: not archived, still eligible, inside its parent, and never the fixed link of a saved line.
- **Text.** The scanned text goes on the page by `textContent` and in the address as one encoded parameter; links come from the server and start with `/?`. A scanned address is never followed.
- **Saving.** Fill and count change the draft or the select only. A scan is never sent again after a lost answer.
- **RULE ZERO.** No type, field or page is named. Which number counts comes from the design or is the only number. The click test uses made-up types. No hand-made page.
- **Pages without codes** ask nothing until something is scanned. They do carry the reader, and bare confirm pages now carry the page script (its hash was already allowed there).
- **Tests.** None deleted or skipped. The "what a form did" check moved to the end of its test, unchanged. The shard list gained 841 only. The new controls name text that is there once and can go red.

## Filed
1. **Cure with the two above: an unknown code in a link box picks the nearest match.** `scan-client.ts:171` presses Enter in the box, and Enter takes the first result (`surface-client.ts`, `lookup`). Case: label BRG-62 of an archived item, scanned in a line's item box, takes BRG-6204, though BRG-6205 matches too. The server has already said "only a part of a name or number". Typed Enter did this before, but the rule here is: unknown is said, several are asked. Show the results and choose none.
2. **A scanner that ends with two keys (Enter twice, or Tab and Enter) still sends the form.** Only the first is stopped, then `burst` is null (`:52`). In the Name box of a plain form the second Enter saves the record. Swallow Enter and Tab for a moment after a scan.
3. **"Never away from a form that is being filled" holds for three named forms only** (`:93`). On another page with a form (a note why a document was not sent, a repeating journal, a booking form), a scan with the cursor in a date or number box, or in none, opens the record and what was typed is lost. Ask whether any form on the page was changed.
4. **Undo refuses on a new line with a copied price.** The price is copied as stored (12.500000), the Undo press sends it back as 12.5, `same()` (`:2518`) compares the text and says the line was changed. Compare numbers as numbers. The tests have no copied price.
5. A scan that starts while the box before it is being replaced is cut in two, and its second half is looked up as a code. The Enter that the script itself sends can also end a scan that is being typed.
6. After a lost answer the next scan gets a 409 and the lines are replaced: what was typed in them since is gone. The status check of blocking 1 cures this too.
7. An empty date box keeps the half date a scan typed: its value is empty before and after, so nothing is put back.
8. The record box of a company's own button form takes no scan as a box, only through its search. Say so under Not here.
9. A scanner slower than 50 ms a key is not known as one; already said as not verified with a real one.

## Not read
- Results of any test, control or CI run. `ci.yml` and `package.json` only by comparing their lines; the saved pages not at all.
- The merge engine, the part pairs and the assistant panel beyond their diffs.
- Every form of the shell for Filed 3: the ones named were seen in the code, not tried.
- What a search costs on a full design.
