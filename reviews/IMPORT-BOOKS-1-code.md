Verdict: REVISE
f8bb06e1f07785597aefd6c5e926368b0a98d441 (code of 5a6e61137), against 8ff7509bb
Read so far (code, not run): db/migrations/0379; runtime/src/import-profile/{pasted-table,month,plan,exact-decimal}.ts and the parts of profile.ts on number style, date order and total rows; postgres-provider/src/{record-file-import,file-import-return,file-import-part,record-file-read,row-matches,open-item-step-engines}.ts; canonical-model/src/{file-import,row-step,open-item-row-step}.ts, step-catalog diff; customization apply + change-kind of declare-file-import, rows-pages, opening-bills (most); apps/web file-import-page.ts, renderFileImport in surface-runtime.ts, the form reader in app-server.ts; tests import-rows-edges, import-rows-clicks; the list of moved tests and controls.
Not read yet: the rest of the surface-runtime and app-server diff, step-engines.ts / step-button.ts / give-numbers / line-cost-move / time files (BUTTON-ACTS-1, reviewed on its own), customization-service.ts, upgrade-replay.ts and the replay test, declare-budget change kind, ci.yml, snapshot, test bodies other than those named. Nothing was run: every point below follows from reading.

## Blocking

1. **MONEY: the same list posts a row twice once somebody corrected the name it is known by.**
   packages/postgres-provider/src/record-file-import.ts, againstRecords, the loop `for (let again = 0; open.length; again++)` with `takenIds` (row-matches.ts). The row is looked up by the key columns as they stand NOW; not found, it gets the ID of its key; is that ID taken, the loop takes the next one. The comment says "archived or undone keeps its ID", but `takenIds` also answers LIVE, posted records.
   How: the lane's own "From the bank" page, rows the same by Name. "Transfer 11", Heron Sailing, 500.00 is brought in and issued. Somebody corrects the Name on the record to "Transfer 11 Heron" (POSTED-FREEZE leaves a value nothing posts editable). Next week the bank list is pasted again: the key "transfer 11" is on no record, ID 0 is taken, ID 1 is free, the page says "Ready to add 1 record", and 500.00 is issued a second time. IMPORT-FILE-1 did not have this: there a row whose record is live is "added before", whatever was edited (addedBefore looks at `returned` and `archived`).
   Cure: takenIds tells which of the IDs are live and not in `gone`; such a row is refused by name ("The record this row made is there under another Name") or counted as there. Only an archived or undone one moves on to the next ID. One PostgreSQL test and one control (money).

2. **The FILE way in is dead on every page a company designs with an amount or a total.**
   apps/web/src/file-import-page.ts: the multipart upload form holds `${asked(page)}`, so the browser sends `currency:<column>` and `total:<column>`. apps/web/src/app-server.ts, readFormSubmission (import upload): any key other than artifact, importAction, _csrf throws "Invalid import upload." The page answers 400 UNTRUSTED_CONTEXT_REJECTED (403 in the real sign-in). The lane's diff of app-server.ts only deletes; the reader was never widened, and its answer would drop the currency and the total anyway.
   How: "Open bills at the start day", choose bills.csv, currency CAD, total 1,500.00, "Read the file": error page. The same for the budget page and for the harbour's three pages. Not seen because every test of a designed page pastes; the only setInputFiles on an import page (file-import-clicks) uses a page without columns or totals.
   Cure: let the reader take `total:` and `currency:` keys (once each, short, only on importFile) and pass them on; one test that uploads a real file by multipart to a page with a total, one in the staff sign-in.

3. **MONEY: a row in another currency is dropped as "added before".**
   record-file-import.ts, againstRecords, compares only the columns of the list. The currency a person says once for all rows (`saidCurrencies`) is no column and is never compared.
   How: rows are the same by Customer, Date and Amount. A receipt of Otter Tours, 2026-02-02, 300.00 CAD is there. The list of the USD account is pasted, currency USD, total 300.00: the row is "Added before, not added again", the typed total ties, "Nothing to add". 300.00 USD never gets in and nobody is told. The same with `replace` where the amounts are equal. (Where the amounts differ the totals table does stop it.)
   Cure: compare each said currency with the record's own currency field; another one refuses the row in words ("its currency is CAD, not USD").

4. **RIGHTS: taking an import back shows a value that is hidden from the reader's role.**
   file-import-return.ts, takeBack: `Before that stood on it: ${one.before}` is printed to whoever may take the import back. `before_words` was written with what the IMPORTER may see. The press that replaces does check `withheldFieldIds`; this one does not.
   How: the company hides "Fee" of "Berth fee" from the role Dock clerk (READ-SCOPE-1), who may add and archive. The manager replaced 2,000.00 by 2,100.00. The clerk opens the page, "Take this import back", and reads "Fee: 2,000.00".
   Cure: keep the field IDs with the words (or ask for all fields of the type), and leave out what is withheld from this reader ("something you may not see"). 0379 is not on main, so the column can still change.

5. **"Then do: move it" never works without "the same".**
   record-file-import.ts, evaluate: with a step and no `same`, `sorted` is null and `planned: (sorted?.rows ?? [])` is empty; at the second look every row is refused with "It changed while it was read. Read it again." designProblemIn and stepStands ask for `same` only when the step posts, and the guidance says so too. So a company can publish a page (Work order, file, then "Release") on which every row is always refused, with an untrue reason. No test runs a move on rows.
   Cure: plan from `sorted?.rows ?? good` with the IDs of addedBefore (none while there are stops), and a test of a move with and without `same`; or refuse such a design when it is drafted.

6. **MONEY (small): a total that "has to be typed" is not compared when its column is left out.**
   typedTotals: `if (!text || at < 0) continue;` saidProblem only asks that something was typed.
   How: "Fee" is optional, its total must be typed. The file calls it "Amout"; the person leaves that column out and types 24,000.00. Twelve records without a fee are saved; the approver had read "Unless the rows add up to it, nothing is saved".
   Cure: a typed or required total whose column goes nowhere is a stop.

7. **RULE ZERO (4c), small: the block's Customize form knows two engines by name.**
   change-kinds/declare-file-import.ts, fileImportOffers, calls rows-pages.ts pageOfEngine, which asks `stepKind === 'carryIn'` and reads `def.companyBudget`. canonical-model/src/file-import.ts typeDesigns also reads `companyBudget` to know that rows are read as figures. A third engine could offer its page only by a change in this block. By rule 8 of RULE-ZERO a private wire blocks; the orchestrator may rule that this goes with the join.
   Cure: the entry of the engine (catalogue) says "a page to start from" and "my rows are read as figures"; the block asks the catalogue.

## What held (the points weighed most)
- Two tabs, two presses, a lost answer: the lock of the type, IDs by key, the primary key and one request key for each row; "not known yet" is said for a lost answer.
- 1.234,56 and 1,200: one style for a column, asked or refused, never guessed. 03/04/2026: refused unless the column proves its order. (12.00) is minus.
- Half a file: each record with its step whole or not at all; a stop names what is in and what is not, with both sums (ruling on the design read).
- Nothing posts without the yes: HMAC over rows, IDs, figures and file; every row tried again; the engine compares once more.
- Another company: lookups and writes carry the company; the right is asked for each row. A record the person may not open is "cannot be brought in".
- Taking back something that was built on: by the engine's own undo, which refuses. Archiving a posted record is refused by POSTED-FREEZE.
- The runtime half names no bank, file layout or document type; pages are saved design; both hand-made pages and their addresses are gone; the harbour test uses made-up types.

## Filed (not blocking)
- profile.ts possibleTotalRow: a budget of Jan 1,000, Feb 1,000, Mar 2,000 refuses March as "looks like a total", and its advice (move the row up) cannot be followed in a grid of months. The deleted page took it. Better: not for rows that have a key.
- pastedCsv: a first row without any digit is taken as headings, though the page has names for its columns: that row is not saved, and only the matching page shows it.
- exact-decimal.ts (older): "(-100.00)" reads as plus 100.00.
- The file of refused rows gives a cell back as it came, also "=HYPERLINK(...)" (older; now also for pasted text).
- Typed total over a list of two currencies: refused rows of the other currency are added into one sum.
- `issueBill` is not offered where the type has `carryIn`: a page that issues rows goes idle on the day the old bills are switched on.
- The approver reads "up to 100 at once" for a page with a step; the limit is 50.
- JPY amounts are shown with ".00".
