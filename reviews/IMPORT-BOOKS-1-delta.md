Verdict: ACCEPT
5b6a4ff0d76033d8fe636cc15af6005b32073b66

Range read: f8bb06e1f..5b6a4ff0d (10 commits, 31 files), against reviews/IMPORT-BOOKS-1-1227.md points 1 to 7. Code read only; nothing was run, so "green" below is always the lane's own word.

## What was read
- Whole difference: app-server.ts, migration 0379, record-file-import.ts, file-import-return.ts, row-matches.ts, exact-decimal.ts, plan.ts, canonical-model (company-budget, file-import, open-item-row-step, row-step, rows-taken), customization (rows-pages, declare-file-import, declare-budget, opening-bills), all changed tests, helpers and controls.
- Around it: in record-file-import.ts the check, the match with records, trying and writing rows, confirm, the totals and currency questions; takeBack in file-import-return.ts; all of 0379; the number reader and row reader of plan.ts; the upload and paste forms and their reader; the page's file, paste, check and confirm steps in surface-runtime.ts; file-import-part.ts.

## Blocking
None.

## 1. Is each point cured in the code?
1. **Same list after the name was edited: cured.** takenIds (row-matches.ts:142) now says whether the record with that ID stands or is archived/undone. One that stands refuses the row by name and never moves on to the next ID (record-file-import.ts, `now === 'stands'`). Tried on paper: voided, brought in again and then renamed (stops at the second ID); archived, brought in again, first one restored (refused); a name given to another row's name (refused, two fit); a second press or a lost answer (the lock of the type, then the primary key); a person who may not open the record (gets only "cannot be brought in"). Two narrow ways round are filed (F1, F2).
2. **A file on a page with a total or currency: cured.** The reader takes `currency:` and `total:` once each, text only, at most 64, only on importFile, and passes them on; the page uses them exactly as for pasted rows. Anything else is still refused (400; signed in 403). The real form is pressed in the browser, over HTTP and signed in with its token.
3. **300.00 USD beside 300.00 CAD: cured.** Each currency said once is compared with the record's own currency field, before "added before" and before "replace". A currency that stands in a column was compared already; a type with one fixed currency stops the whole list. A currency the person may not see refuses the row instead of guessing.
4. **Hidden value at "Take this import back": cured.** Each old value is kept with its field, and shown only if this reader sees that field on the record now. It is the only place that reads the old values back. The column of plain words is gone from 0379.
5. **A move without "the same": cured.** Rows are planned from the readable rows with the ID of their content; nothing is planned while there is a stop. A second press finds the records.
6. **A typed total whose column is left out: cured**, at the check and again at the yes, for a total that must be typed and for one that may.
7. **Engines named in the block: cured.** The page an engine starts from, and "my rows are read as figures", now stand with the engine. file-import.ts, declare-file-import.ts and rows-pages.ts name neither; a test holds that.
- **"(-100.00)"**: refused in plain words. Other spellings with two signs, such as "-(100.00)" and "$(-100.00)", are no number either, so none is read as plus.

## 2. Did the cure open anything new?
No. The import function still takes only records written in this transaction, one yes covers rows, IDs and figures, and the 0379 functions keep their company and right checks and their grants. No number that was read before is now read with another value, except the double signs, which are refused.

## 3. Was a test, control or limit weakened?
No test was removed or skipped; no limit was raised.
- `ib-key-is-there` and `mi1-bill-twice`: their claim is now "known as added before", because the new protection stops the double anyway. "Never made twice" is proven by the new `ib-row-became`. Together they prove more than before.
- `paste-two-readings-asked`: moved to the line that really decides. The claim is the same; the old mutant had survived.
- `paste-corrected-amount-not-called-saved`: only the expected words changed.
- The four new controls (`ib-row-became`, `ib-said-currency`, `ib-hidden-before`, `ib-total-without-column`) each break the thing they name.

## 4. RULE ZERO
No engine or shared code names a page, a type or a company, and the block asks no engine by name. The tests use made-up types (Mooring, Haul, Locker, harbour). One thing for the orchestrator to rule on at the join, F3.

## Filed (not blocking)
- **F1.** The ID of a row also holds the list of "same" columns. If a record brought in as "Transfer 11", 500.00, is renamed AND the company then changes what makes rows the same (from Name to Name and Date), the old list finds neither the name nor the ID and offers 500.00 again. Two rare things together, the person still reads "Ready to add 1 record", and an issued receipt's own Edit is closed (the lane's test shows it). Cure when wanted: ask the kept import rows too.
- **F2.** A record typed by hand, which the list then called "added before", leaves no trace of that row. Renamed afterwards, the row is offered again. Same limits as F1. A supplier or customer that was archived and added again under the same name is, in the same way, another one for the key.
- **F3.** `rows-taken.ts` is a new small catalogue. The head of engine-sources.ts on this branch says it is "the fourth and last shared catalogue ... there is no fifth". It follows the ruling on point 7 and is no private wire, so it does not block; at the join of 283 either fold it into an existing catalogue or correct that sentence. Its map keeps one entry for a type: a second engine reading the same type would replace the first one's "read as figures".
- **F4.** The refusal "somebody changed its Name since" names no way out (give the old name back, or archive the record). It matters on a budget: a fee moved by hand from January to February makes January refused for good.
- **F5.** A cell such as 2027-01-02 in a column of numbers is now told it "has two signs for less than nothing". It is refused rightly, with an odd reason.
- **F6.** origin/main has a 0379 of its own (0379_role_sends.sql). The record says the number is provisional; the join must renumber, and the 0379 comments and any control that names the file go with it.
- The seven older remarks under "Filed" of the first review stand as they were; the lane says so.

## Gates
The gates that matter are on the lane's list: the controls on the changed files, architecture, unit, compiler, integration. After the renumbering at the join, the migration, the database picture and the controls that name 0379 have to run again.

## Not read
Nothing was run. Not read: the rest of surface-runtime.ts and app-server.ts, step-engines.ts and the engines behind Issue and carry-in, customization-service.ts, the upgrade replay beyond its new test, the unchanged parts of the test files, `return_file_import` and the other functions of 0377, ci.yml. Of the schema snapshot only the changed lines were read, cut to 300 characters each.
