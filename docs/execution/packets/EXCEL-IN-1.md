# EXCEL-IN-1: a file of thousands of rows goes into a record type, and comes out again in one press

Status: DESIGN
CI tier: pull request

**Which blocks make this, and can a company build it without us?** The block that is there, "Records from a file" (`declareFileImport`), widened; the job engine of BULK-1, widened; the writer of LINES-AT-ONCE-1. No new page, block, job engine or Excel reader. A company adds, changes and takes off the block in Customize or by the assistant's draft, on any type it made.

## For the owner: grants
**No new function, login, role, right or table.** Migration `0407_file_jobs.sql` (provisional; the brief's 0406 is BULK-1's after the merge) says these seven functions anew, with the same name, arguments and callers:

| Function | Who calls it today | What becomes different |
|---|---|---|
| `bulk_job_gather` | the pages, for one's own job | a job that is still being put together may take a row again with what its check found |
| `bulk_job_undo` | the same | puts back what a file made too (last row first) |
| `bulk_jobs_due` | the worker | also names a file job whose rows are still being checked |
| `record_file_import` | the pages, inside the writing transaction | an import may be written in many transactions if it is this person's own running job |
| `bulk_job_said`, `bulk_job_kept` | nobody | how many rows are checked; values of a file job stay 90 days as those of a change |
Each still asks inside: the signed-in person, their own job, a company they work in. An AI employee, an automation and a robot are refused.

## What is widened
1. **The file.** `.xlsx` beside CSV and pasted rows, by the one reader (`file-table.mjs`) in its worker without network. The person picks the sheet and the row with the names; one is proposed and the page says which.
   - A cell is read as the column of the record is. A date cell is a date; `00123` shown by the cell's own format stays `00123` in a text field; a currency in the format has to be the currency that was said; an empty cell is empty.
   - A formula counts by the value kept in the file, and the page says how many there are. One without a kept value, an error (`#N/A`), a percentage in a number field, a merged cell and a number written as text that reads two ways are refused by row and column.
2. **Up to 5,000 rows, 2 MB.** Where jobs are open, a file with more rows than one transaction holds today (100; 300 with a key), or one with lines, is a job of the one engine. Smaller ones stay as they are: whole in one transaction. A page whose rows are followed by a step that posts stays at 50 rows.
3. **Records with lines.** The block may say `lines`: which kind of lines. Rows that agree in the columns that make rows the same are one record; its own columns have to agree in all of them, the others are the lines. One wrong row leaves the whole record out, by name.
4. **Links.** By name, code or number. Two that fit: refused. One that is missing is refused too, unless the block says for that column "make it"; then the review says how many are made, each by its type's own create, in the person's own right.
5. **The assistant.** The person gives the file in the chat. The assistant proposes type and columns, the same check runs, its card shows the same review, and the same yes begins the job.

## What a person reads and presses
1. "Import from a file": file, sheet, row with the names. "Read the file".
2. Columns and where they go, currencies, and (if rows are the same in every cell) whether they are separate records. "Check the file".
3. "Checking: 1,200 of 5,000". It goes on when the page is closed. "Look again", "Stop".
4. The review: how many are new, how many change (old and new value), how many are in already, how many linked records are made, five examples, totals of each amount in the file and in the records, every wrong row with column and reason, and those rows as a file. One button: "Add 4,963 records".
5. Progress with "Pause", "Stop", "Go on with the rest"; what was refused later is named with its reason. At the end "Take this import back".

## Refusals in words (new ones)
- "The file has more than 5,000 rows. Split it; a row already added is not added again."
- "This sheet has no row with names here. Choose the row that names the columns."
- "The formula has no value in the file. Open it in your spreadsheet, save it, and bring it again."
- "It is a percentage. Write the number this field should hold."
- "Rows 12 and 15 say a different Customer for the same Number, so the whole record is left out."
- "No Supplier is called “Bolt Barn”." / "2 are called …" as today.
- "Something about this row came out differently from what you read. It was not saved."
- "Added by somebody else since you read this."

## Once only, and two people at once
- A row's record has the ID that IMPORT-FILE-1 gives it: from company, type and the row's own content, or its key. The primary key refuses a second, whoever brings it, from whichever file. So two presses, a lost answer, a restart and the same file again make nothing twice; rows that are in are counted as "in already".
- A piece of up to 50 rows writes its records, their origin and their marks in ONE transaction: all three or none. A stopped program goes on with what is not marked. What a piece does not take goes by itself, with its reason.
- The yes belongs to what was shown. Each row keeps a digest of how it came out in the check; if it comes out differently when it is written, it is not saved and is named.
- A key that somebody used in between is asked again inside the writing transaction.

## The check is the real thing
Each row runs through the type's own create (or edit) in a transaction that is undone: rights, own records only, hidden and required fields, rules, uniqueness, totals, followers and approvals are those of a row by hand. Fifty rows at a time, so nobody waits long. Two rows of one file with the same unique value are compared over the whole file.

## Taking it back
A job of the engine, with a preview. Made records are archived as today: this program never deletes business records. One that something rests on, or that somebody worked on or changed, stays and is named with why. A changed record gets its old values back at the revision the import left; one changed since stays. Linked records the import made go last, if nothing uses them. After 90 days the old values are gone; made records can then still be archived with the button of today.

## When the design of the company changes
The job keeps a digest of the create, the edit and the block. Another one pauses it: "Go on with the rest" checks the rest anew; or put back what was done. A block that was taken off stops new files, not the taking back.

## Rights and companies
Everything runs as the person, in the company of the page. Rights are read from the database before each row. The job, its rows and its values are seen by nobody else; an owner sees that it runs, whose, how many and how far (as for every job), and can stop it. A second company sees nothing of it. Built-in papers (orders, bills, receipts) stay refused as today; so does everything issued, signed, posted or counted.

## What is stored
Name and digest of the file, the columns that were chosen, and in the job's rows the cells, for as long as it can be taken back, 90 days at the most. **The file itself is not kept**, as today.

## Expected cost (to be measured)
| | Check | Write |
|---|---|---|
| 5,000 plain rows | about 1 to 2 min | about 1 to 2 min |
| 500 records of ten lines | about 1.5 min | about 1.5 min |
10,000 rows: twice that; the page of the file would then be above 2 MB, so the limit stays at 5,000. Two pieces beside each other, never more, so other people's pages keep their speed.

## Left out
Lines added to a record that is there; lines of lines; rows followed by a step above 50; built-in papers; `.xls` and `.xlsm`; keeping the file; AI employees; the real sign-in, where all of this stays closed.

## Question for the reader
"What was made goes" is read as archived, because AGENTS.md section 5 forbids deleting business records.
