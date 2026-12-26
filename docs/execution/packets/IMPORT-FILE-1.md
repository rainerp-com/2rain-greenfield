# IMPORT-FILE-1 — a list takes a file of records: the good rows are saved, the wrong ones come back as a file, and an import can be taken back

Status: BUILDING
CI tier: pending full
Branch `packet/IMPORT-FILE-1` from `packet/BATCH-277` 13bc904ac. Finding F1 of TASKS-BOOKS (task 4). No role, right, ledger role, account or tax rule. No assistant, no model call. No question for the owner so far.

## What exists and is reused
- The engine of ONBOARDING-IMPORT-1: CSV reader, dry run, one writer transaction with the ordinary create of each row (`record-import-*.ts`), and the column profiler (`import-profile`).
- The parked page `packet/AI-IMPORT-S1` 3490a5ea0, read and brought over by hand: matching, a missing column as a reviewed field, the bounded worker, the check bound to Confirm, record IDs made from a row's own content, two presses at once.
- The ordinary archive of each record type, with its own refusals.

## What is new
1. **A part of the design, `fileImports`** (Customize kind `declareFileImport`: a record type, on or off). Without it a type has no page, no link and the same bytes. It is offered for a type with a list, a page and one ordinary create. Not for lines, and in words not for types whose papers are issued, signed, posted, counted or moved in stock.
2. **Good rows.** The check names each wrong row, its column and the reason; "Save the 10 good rows" adds the ten in one transaction. The two come back as a CSV with one column more, "Why it was not saved"; that column is never read and never part of a row's identity, so the corrected file and the whole file can both be brought again. A total that does not add up still stops the whole file.
3. **Money.** For every column that goes to a money field the person says its currency; nothing is chosen for them. Another currency than the field's, or one the file names anywhere (cell, heading, currency column, total label, in any spelling of case or separators), is refused. Nothing is converted.
4. **Links by name.** A column can go to a link. One record of that name that the person may read: linked. None, or two: the row is refused and says which.
5. **Migration 0353:** `platform.file_imports` (file name, company, type, who, when), `file_import_records` (row and record), `file_import_returns` (what was taken back). Append-only, no table grant. `record_file_import`, called inside the import's own transaction, accepts only records this same transaction created by this person. `file_import_list`, `file_import_origin`, `return_file_import` ask the type's own read right and company.
6. **"Take this import back":** one press, the ordinary archive of each record, in the person's own archive right. A record that anything names stays and is named with what uses it. Rows taken back may be imported again.
7. **The record's page** says from which file it came, which row, by whom and when.

## Doors and functions that change
- `staff_member_closed_part` / the kind lists: the kind waits for its own review, closed in the real sign-in.
- Surface manifest: `fileImports`; operation reader 261. `/` gains `importFile` (GET, POST).
- `importRecordReader`, `evaluateScalarRecordRows`: archived rows, links, the values read back.

## Where it meets others
FILE-OFF-1 (files of a record) also takes migration 0353 and a panel on the record's page: the join renumbers one. ROLE-LINE-1: rules on a line; lines are not offered here.
