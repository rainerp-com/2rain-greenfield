# EXCEL-IN-1: a file of thousands of rows goes into a record type, and comes out again in one press

Status: CODE FINAL, 29 December 2026. In the local demo only; behind the real sign-in it is closed.
CI tier: pull request

**Which blocks make this, and can a company build it without us?** The block that is there, "Records from a file" (`declareFileImport`), widened by two choices ("Rows that are the same are one record, and each of them is one …", "A missing record may be made"); the job engine of BULK-1; the writer of LINES-AT-ONCE-1; the one Excel reader (`file-table.mjs`). No new page, block, job engine, reader or package. A company adds, changes and takes off the block in Customize or by the assistant's draft, on any type it made. Base: BATCH-286, with LINES-AT-ONCE-1 (50067b7a0) and BULK-1 (8cfc6830b5) merged. Design ACCEPT at ef47f07b36, with six rulings.

## Done when
| | Test |
|---|---|
| 5,000 rows go in, 37 wrong ones named, the rest right; stopped at seven moments, nothing twice; the same file again; one press takes it back; a second company sees nothing | `test/postgres/file-jobs-many.test.ts` |
| by clicks: set up in Customize, a workbook in, the wrong row as a file, back out | `file-jobs-clicks.test.ts` |
| by the assistant: its draft sets the block up; a file in the chat, a question, the card, the yes, taken back | `file-jobs-assistant.test.ts` |
| links, changed rows put back, sheets, one question for a column, archived ones brought back, the design changes on the way | `file-jobs-design.test.ts`, `file-jobs.test.ts` |
| the three doors of `record_file_import`, a right taken away in the middle, two people with one file, numbers not used up, what a check holds | `file-jobs-people.test.ts` |
All on types made up in the test (lanterns, makers, voyages with stops). Controls: `test/evidence/EXCEL-IN-1.expected-red.json`, each run red and restored.

## For the owner: grants (migration `0407_file_jobs.sql`, number provisional)
**No new function, login, role, right or table.** Seven functions are said anew with the same name, arguments and callers. Each still asks inside: the signed-in person, their own job, a company they work in; an AI employee, an automation and a robot are refused.
| Function | Who calls it | What is different |
|---|---|---|
| `record_file_import` | the pages, in the writing transaction | an import may be written in many transactions, only if it is this person's own running job, of that type and page, and only for rows that the check marked |
| `bulk_job_gather` | the pages, for one's own job | a row of a file that is still being checked may be written again with what the check found |
| `bulk_job_undo` | the same | also archives what a file made, last row first |
| `bulk_jobs_mine` | the same | also shows files that are being checked or wait, for a day |
| `bulk_jobs_due` | the worker only | also names files whose rows are still being checked |
| `bulk_job_said`, `bulk_job_kept` | nobody | how many rows are checked; the values of a file stay 90 days as those of a change |

## How it works
1. **Two jobs for a file.** The first holds its cells, goes once to a worker without network, and is never begun. The second holds one record for each row, or for each group of rows that are one record. So nothing is carried in the page, and there is **no limit on rows**: bounded are 16 MB of file, 192 MB unpacked, two files read at once, and a piece.
2. **The check is the real create or edit, undone,** 50 rows in a transaction, three beside each other. Rights, own records only, hidden and required fields, rules, uniqueness, totals, followers and approvals are those of a row by hand.
3. **One yes, then pieces of 50.** Records, their origin and their marks stand in one transaction: all three or none. A row that comes out otherwise than it was shown is not saved, and named. A record with its lines has a transaction of its own.
4. **Taking back** is a job of 20 a piece (4 with lines): made records are archived, changed ones get their old values; what is used or was changed since stays, by name. The same file later says that they are archived and offers to bring them back.
5. **The assistant.** "Attach a file" below the chat keeps the file and writes its name into the message. The AI says where it goes and what the person said of a column; it sees headings and one sample of each, never the rows. What only a person knows (currency, how a number reads) comes back to it as a question. Its card says all the page says, always waits for a yes, and links to the page. The company's limits are asked for every kind of act and type the file touches.

## What a piece of fifty holds, and for how long
Held to the end of its transaction: the fence that keeps a release from being published, the rights as they were read (a change of roles waits), its own rows, for a numbered type the row of its number series, **and when writing the row of the company, as every create does**: other people's new records of that company wait that long. A check holds the row of the company no longer: that is the one change in the kernel (`requireActiveCreateLegalEntity`, only for a create that moves no stock or money, and only in a rehearsal, which is always undone); it halved the time of a check. Writing: usually 0.5 s, at most 1.3 s. A number drawn in a check goes back with it (tested).

## Speed (sandbox, 4 cores, database and test program on the same machine)
| | Check | Write | Taken back | A page of somebody else (0.09 s before) | Somebody else's save (0.03 s before) |
|---|---|---|---|---|---|
| 5,000 rows of 20 columns | 54 s | 103 s | 64 s | 0.10 s, at most 0.29 | usually 0.3 s while it writes, at most 0.9 |
| 5,000 rows with three links | 48 s | 98 s | 60 s | 0.08 to 0.13 s, at most 0.36 | the same |
| 500 records of ten lines | 143 s | 133 s | 53 s | 0.08 s, at most 0.31 | usually 0.08 s, at most 0.4 |
| 50,000 rows of 20 columns (4 MB) | **9 min** (11 beside other tests) | 32 min beside other tests | 27 min beside other tests | 0.1 s in the check; 0.35 s in the write beside other tests, at most 1.4; 0.29 s after it, with 50,000 in its list | 0.05 s in the check; 0.44 s in the write, at most 1.1 |

Opening 50,000 rows takes 11 s and choosing the columns 15 s, both in the worker. Memory: the parser 440 MB while it reads; server and test program together at most 2.2 GB. Two faults were found by measuring and cured: a check locked the company; and **every page of a list read the whole list to prove the right to it** (`workspace-entry.ts`), 18 s at 20,000 records, whoever had made them. It reads one row now.

## Decisions, one line each
- A CSV of at most 100 rows (300 with a key) without lines goes the way it did, whole in one transaction; so does a page whose rows are followed by a step.
- Pieces of one company come one after another: two would only wait for each other, and people for both.
- Kept chats still have no `lines` for one record typed in the chat (LINES-AT-ONCE-1); a file of them they can bring.
- An AI employee brings no file; it is told nothing of them.
- An import always asks for a yes, also where a company lets its AI act by itself.
- The pins of customer B moved by additions only (the widened block and its words).

## Left out
Lines added to a record that is there; lines of lines; rows followed by a step above 50; built-in papers; `.xls` and `.xlsm`; the real sign-in.

## Checked
28 database suites whole (files, imports, jobs, records with lines, the signed-in import), the three of the signed-in chat, grants and migrations; 33 unit, agent and integration files of what was touched; all of architecture; types, lint, format, `regen-shared --check`, `check-expected-red`. The six controls of this packet and the five that moved were run red and restored. Red and named below: what needs a real Docker, one shard budget, one older type error.

## Not checked
A full CI run; four tests of `repository-hygiene` that need a real Docker (the three "matrix pre-lock guard" and "matrix lock and legacy-process waits"); one type error that BATCH-286 brought (`scan-lines-kept-clicks.test.ts` 401); a workbook saved by Excel itself (the tests write their own; the reader's older tests hold real ones); a server with several programs beside each other (two programs are played by two jobs' workers in one).

## For whoever joins this
- A create takes the row of its company `FOR NO KEY UPDATE`; `FOR SHARE` would keep the same promise and let creates of one company run beside each other. That touches every write, so it is proposed and not done here.
- Shard numbers 855 to 860 and reader rung 284 are provisional, as the number of the migration. The shards 745 and 850 to 853 are over their time since the merges (`test-reachability`, one red); whoever joins numbers them anew.
- Two controls point at 0407 now (`import-door-without-press`, `bulk-undo-beside-a-piece`), because it holds the live text of both functions; three followed a line that moved (`aim1b-f12-row-limit`, `paste-needs-the-right-to-add`, `given-record-not-as-read`).

## Test it yourself
1. In the demo, open Customize, "Records from a file", choose a type of your own, "Draft change", "Approve", "Activate now".
2. On the list of that type press "Import from a file" and choose an Excel file. Pick the sheet, "Read this sheet", look where the columns go, "Check the file".
3. Close the page and come back: the file stands under "Files under way". Read what is new, what is wrong and the sums, then press "Add … records".
4. Press "Take this import back", read it, press "Take back … records". Bring the same file again: it says they are archived and offers to bring them back.
5. Open the assistant, press "Attach a file", send. Answer what it asks, read the card, say yes.
