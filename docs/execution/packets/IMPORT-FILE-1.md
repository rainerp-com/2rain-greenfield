# IMPORT-FILE-1 — a list takes a file of records: the good rows are saved, the wrong ones come back as a file, and an import can be taken back

Status: BUILDING
CI tier: pending full
Branch `packet/IMPORT-FILE-1` from `packet/BATCH-277` 13bc904ac. Finding F1 of TASKS-BOOKS (task 4). Critical by content: one migration, grants, records written and archived. No role, right, ledger role, account or tax rule; no assistant, no model call. No question for the owner.

## Claims
1. **A part of the design** (`fileImports`, Customize "Records from a file", kind `declareFileImport`). Without it a type has no link, no page and the same bytes; customer B's pins moved by additions only (one offer list, one kind). Closed in the real sign-in: the kind stands in `STAFF_KINDS_AFTER_OWN_REVIEW`.
2. **Offered** for customers and suppliers, items, places, and any type a company made with a list, a page and one plain way to add. Refused in words: lines, and types whose records are issued, signed, posted, counted or moved in stock.
3. **Good rows.** Twelve rows, the 7th without a name and the 11th with 31 February: the page names row, column and reason (rows as a spreadsheet counts, headings are row 1: 8 and 12) and offers "Save the 10 good rows". They go in in one transaction, in the person's own create right. The two come back as a CSV with one column more, "Why it was not saved".
4. **Nothing twice.** The same file, the two rows corrected in the file given back, and the whole file corrected the same way are the same twelve records. Two presses of one Confirm add once.
5. **Money.** For every column of money the person says the currency; nothing is preselected. Another currency than the field's, or one the file names in a heading, cell, currency column or total label, in any case or with any separator, is refused; nothing is converted. A price whose currency stands in its name, and a customer's credit limit, count as money.
6. **Links by name** or code, found as that person: one is linked, none or two are named in the row's reason.
7. **"Take this import back"**: one press; the ordinary archive of each record, in the person's own archive right. What anything names stays, also by a stored ID no link declares, and in another company (told without a name). So does a record something has happened with since (`press_touched`: time, a file, a bill, a booking, another step). Each that stays is named with why. An edited field alone is no use. Rows taken back may come again.
8. **The record's page** says from which file and row it came, by whom and when, and when it was taken back.
9. **The database** keeps an import only for records this person made in this very transaction (`record_file_import`, `return_file_import`), and answers only a holder of the type's read right, for the import's own company.

## Doors and functions
New: `GET/POST /?importFile`; migration 0353 (three tables, only added to; ten functions, seven EXECUTE grants to `north_star_runtime`); `file-import.ts`, `record-file-import.ts` (runtime, provider), `file-import-return.ts`, `file-import-page.ts`. Operation reader 261. Changed by a few lines: `evaluateScalarRecordRows` (links, what is made beside a row), `importRecordReader` (archived rows), `readFormSubmission` (640 KB on this address only), the list's heading, the record's page. No function of an older migration is stated again.

## From the parked AI-IMPORT-S1, and what was left out
Kept: matching, a missing column as the Builder's own reviewed field, the bounded worker, the check bound to Confirm, repeats asked about. Both open defects of its second review are closed (claim 5); so are its notes 1, 2, 7 and the two join notes.
Left out: the assistant's part (the brief forbids it); the "$" question, since the person states the currency; "whole or nothing", which claim 3 replaces (a total that does not add up still stops the file); its clicked test on deployed processes, because the part is closed in the real sign-in. Its import link stood on every list; now only where the design says so.

## Decisions
- A file of customers and suppliers asks once which they are; each gets that role beside the record in the same step. Both lists need the right to add roles.
- A record moved to another step since counts as used; a file on it too.
- 100 rows, 64 columns, 256 KB a file; four files are read at once by one server. An import goes back in parts of 20, each whole or not at all; a press that is stopped says so.
- The check and the saving of a file have 15 seconds, not the 5 of an import job, whose limit is unchanged: a hundred rows took about four here, and a busy server refused them.
- One currency for each column of a file: rows in another are refused and come back as a file.

## Where it meets others
FILE-OFF-1 also takes migration 0353 and the record's page: the join renumbers one; if a file can be taken off, `press_touched` decides whether it still counts. ROLE-LINE-1: lines are not offered here. The snapshot was made with C.utf8, as batch 277 made its own.

## Filed
- A heading such as "All fees" or a total called "Total all" is read as the currency ALL (or TOP, TRY): refused aloud, cured by renaming.
- A person who may add customers but not their roles sees the link and then "not found".
- Date-time and address fields, Excel files and updating records from a file are not built.
- Rows are not scanned for viruses; they are only read as CSV and stored as the person's own entries.

## Controls (10, each run red for its reason and restored)
`import-currency-unsaid`, `-heading`, `-total`, `-column`; `import-unchecked-confirm`; `import-rows-twice`; `import-return-uses`, `-right`, `-other-company`; `import-door-without-press`. The parked branch's 15 were not brought. All 8,085 older entries still name live text.

## Gates (Node 22.22.2, PostgreSQL 16)
@@GATES@@

## Test it yourself
1. In the local demo: Customize, "Records from a file", choose Location; approve and activate.
2. Open Locations, "Import from a file": a CSV with `Code,Name,Type` and three rows, one without a name.
3. "Check the file" names that row. Save the good ones, get the wrong one as a file, correct it, bring it again.
4. Open one of the places: it names your file. Back on the import page press "Take this import back".
5. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/file-import.test.ts` (2 minutes).
