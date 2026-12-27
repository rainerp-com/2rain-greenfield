# IMPORT-FILE-1 — a list takes a file of records: the good rows are saved, the wrong ones come back as a file, and an import can be taken back

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/IMPORT-FILE-1` from `packet/BATCH-277` 13bc904ac. Finding F1 of TASKS-BOOKS (task 4). Critical by content: one migration, grants, records written and archived. No role, right, ledger role, account or tax rule; no assistant, no model call. No question for the owner. **Joined in BATCH-281: 0353 is `0371_file_imports`, operation reader 268.**

## Claims
1. **A part of the design** (`fileImports`, Customize "Records from a file", kind `declareFileImport`). Without it a type has no link, no page and the same bytes; customer B's pins moved by additions only (one offer list, one kind). Closed in the real sign-in: the kind stands in `STAFF_KINDS_AFTER_OWN_REVIEW`.
2. **Offered** for customers and suppliers, items, places, and any type a company made with a list, a page and one plain way to add. Refused in words: lines, and types whose records are issued, signed, posted, counted or moved in stock.
3. **Good rows.** Twelve rows, the 7th without a name and the 11th with 31 February: the page names row, column and reason (rows as a spreadsheet counts, headings are row 1: 8 and 12) and offers "Save the 10 good rows". They go in in one transaction, in the person's own create right. The two come back as a CSV with one column more, "Why it was not saved".
4. **Nothing twice.** The same file, the two rows corrected in the file given back, and the whole file corrected the same way are the same twelve records. Two presses of one Confirm add once.
5. **Money.** For every column of money the person says the currency; nothing is preselected. Another currency than the field's, or one the file names in a heading, cell, currency column or total label, in any case or with any separator, is refused; nothing is converted. File and records are compared row by row; where they differ nothing can be saved, and the page says so. An amount the design fills in for an empty cell is told beside the total and stops nothing. A price whose currency stands in its name, and a customer's credit limit, count as money.
6. **Links by name** or code, found as that person: one is linked, none or two are named in the row's reason.
7. **"Take this import back"**: one press; the ordinary archive of each record, in the person's own archive right. What anything names stays, also by a stored ID no link declares, and in another company (told without a name). So does a record somebody changed since ("It was changed after the import.", a credit hold or a limit among them), or with which anything else happened (`press_touched`: time, a file, a bill, a booking, another step). It is asked inside each part of 20 and again after its archives. Each that stays is named with why. Rows taken back may come again.
8. **The record's page** says from which file and row it came, by whom and when, and when it was taken back.
9. **The database** keeps an import only for records this person made in this very transaction (`record_file_import`, `return_file_import`), and answers only a holder of the type's read right, for the import's own company.

## Doors and functions
New: `GET/POST /?importFile`; migration 0353 (three tables, only added to; ten functions, seven EXECUTE grants to `north_star_runtime`); `file-import.ts`, `record-file-import.ts` (runtime, provider), `file-import-return.ts`, `file-import-page.ts`. Operation reader 261. Changed by a few lines: `evaluateScalarRecordRows` (links, what is made beside a row), `importRecordReader` (archived rows), `readFormSubmission` (640 KB on this address only), the list's heading, the record's page. No function of an older migration is stated again.

## From the parked AI-IMPORT-S1, and what was left out
Kept: matching, a missing column as the Builder's own reviewed field, the bounded worker, the check bound to Confirm, repeats asked about. Both open defects of its second review are closed (claim 5); so are its notes 1, 2, 7 and the two join notes.
Left out: the assistant's part (the brief forbids it); the "$" question, since the person states the currency; "whole or nothing", which claim 3 replaces (a total that does not add up still stops the file); its clicked test on deployed processes, because the part is closed in the real sign-in. Its import link stood on every list; now only where the design says so.

## Decisions
- A file of customers and suppliers asks once which they are; each gets that role beside the record in the same step. Both lists need the right to add roles.
- 100 rows, 64 columns, 256 KB a file; four files are read at once by one server. An import goes back in parts of 20, each whole or not at all; a press that is stopped says so.
- The check and the saving of a file have 15 seconds, not the 5 of an import job, whose limit is unchanged: a hundred rows took about four here, and a busy server refused them.
- One currency for each column of a file: rows in another are refused and come back as a file.

## Review: ACCEPT at d98981456 (e58272811). Before it REVISE at eb4211579 (e0fb663c0), two points, both reproduced red first and cured
- **P1, true.** A customer put on credit hold with a limit of 500.00 was archived in silence. It stays and is named; an untouched one goes; a pump changed while the press ran its first part stays too. The first version of claim 7 was wrong.
- **P2, true.** 10.00, 20.00 and a blank that starts at 80.00 showed 30.00 against 110.00 and no button. Now "1 record has no Price in the file and starts at 80.00 CAD.", and the three are saved.
- For the join: a link changed later (batch 278) keeps its record by the same rule, one test is owed there; and a type billed by a stage (STAGE-BILLS-1) is not on this base; its declaration's name goes into `BOOKED_SECTIONS` or `BOOKED_ACTIONS` of `file-import.ts`, with a test.

## Where it meets others
FILE-OFF-1 also takes migration 0353 and the record's page: the join renumbers one; if a file can be taken off, `press_touched` decides whether it still counts. ROLE-LINE-1: lines are not offered here. The snapshot was made with C.utf8, as batch 277 made its own.

## Filed
- A heading such as "All fees" or a total called "Total all" is read as the currency ALL (or TOP, TRY): refused aloud, cured by renaming.
- A person who may add customers but not their roles sees the link and then "not found".
- From the review, not built: the page does not say that a row "added before" is archived, nor that one of the same name exists; the same file first as customers and then as suppliers adds no second role; the list of files is shown to a role that sees only its own records; an archive refused outside the interpreter ends in an error page.
- Date-time and address fields, Excel files and updating records from a file are not built.
- From the second read: a file holds a type's number series for up to 15 seconds; an amount the design fills in is told only when its column is matched.
- Rows are not scanned for viruses; they are only read as CSV and stored as the person's own entries.

## Controls (11, each run red for its reason and restored on the final code)
`import-currency-unsaid`, `-heading`, `-total`, `-column`; `import-unchecked-confirm`; `import-rows-twice`; `import-return-uses`, `-right`, `-other-company`, `-hold`; `import-door-without-press`. The parked branch's 15 were not brought. All 8,075 older entries still name live text.

## Gates (Node 22.22.2, PostgreSQL 16)
- **PostgreSQL, final code, 0 failed, 0 skipped:** `file-import` 10, `-rights` 9, `-changed` 4, `-clicks` 1 (Chromium, the Customize form included), `staff-file-import` 1, `record-import` 1. Before the review's cures: `staff-field-preview` 5, `change-history` 8, `application-grants` 4, `engine-grants-explicit` 6, `staff-open-kinds` 1; with a C.utf8 cluster `migrations` 10, `trust-substrate` 3 (with en_US three of `migrations` fail on the order of two older functions, as the base's picture was made).
- **Unit:** all 536 files green before the cures; on the final code the 82 that read a changed file.
- **Architecture, whole folder:** red only what this sandbox cannot do: `dependency-boundaries` 3 (17 to 19) and `repository-hygiene` 1 (9), a real Docker; `test-lock-observability` 2 (8, 20), user root. For the orchestrator to run.
- Types, eslint and prettier on the touched files, `regen-shared --check`, `expected-red validate`: green. The fresh-tenant picture was made anew and did not change.
- **Not verified:** hosted CI; the part in the real sign-in, where it is closed; three or more people importing at once.

## Test it yourself
1. In the local demo: Customize, "Records from a file", choose Location; approve and activate.
2. Open Locations, "Import from a file": a CSV with `Code,Name,Type` and three rows, one without a name.
3. "Check the file" names that row. Save the good ones, get the wrong one as a file, correct it, bring it again.
4. Open one of the places: it names your file. Back on the import page press "Take this import back".
5. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/file-import.test.ts` (2 minutes).
