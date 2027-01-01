# FILE-SEARCH-1 — a search looks inside files

Status: BUILT, closed (scans and photos wait for the owner's yes; full CI rides the batch)
CI tier: pull request
**Since then:** the process that reads the words of files has the owner's yes of 31 December 2026 and a service of the real sign-in, `staff files`. See [OPEN-FOUR-1](OPEN-FOUR-1.md).
Branch `packet/FILE-SEARCH-1` from `c110f6b0bc` (BATCH-296), with `27fede530f` of OTHER-NAMES-1 (the place in the search) merged. Critical: rights, companies apart, a migration (0485; 0466 until BATCH-303).

**The test of RULE ZERO.** Which blocks make this? The list "Find anything", which every company can take in Customize, and the files any record can have. A company builds the same without us. No type, trade or kind of paper is named; the proof runs on made-up types.

## What a person can do now
Type `E47` in the search box. The answer is the record, and under "Found in": `kiln manual.pdf, page 2: Error code E47: burner blocked, clean the QV-1204 nozzle`. The assistant gives the same, with file and page as its source.
**Try it** (test sign-in): turn the reader on (below), add a PDF to any record, wait a few seconds, type a code that is in it.

## For the owner: everything new, one sentence each
1. A login `north_star_file_reader`: it takes the next file, reads its bytes and hands in its words, and can do nothing else.
2. Four functions for that login alone: `file_text_take`, `file_text_bytes`, `file_text_keep`, `file_text_back` (gives a file back unread). Each asks `file_reader_only` once more who calls.
3. One function for the pages, `file_text_find`: it tells of a file only to who may see AND open it on that record now. Through an AI employee, both it and the person who asks must have that right (`file_text_opens` and `file_text_fields`, inner).
4. Two tables, `file_text_reads` (one row a file: read or not, and what is missing) and `file_texts` (the words). No login reads or writes them.
5. An index `document_versions_content` (from the bytes to their records), and two triggers: one more small row when a file is saved; the words go when the bytes go.
6. A background process, off until the installer sets `NORTH_STAR_FILE_TEXT=on` and `NORTH_STAR_FILE_TEXT_DATABASE_URL`. It is wired to the test sign-in only. **Starting it in the real sign-in is the owner's yes.**
7. The assistant may ask the search over everything, as the person who talks to it. Before, it could not. In the real sign-in it is shut until the owner's yes (`findAnything` in `staff-chat.ts`, BATCH-303).

## Waiting for the owner
Reading scans and photos needs a program (Tesseract, free, on our server): board note `owner-read-scans-and-photos`. Until then a scan and a photo are kept as "not read", with the pages. Words that a scanner put under its picture are read already, and marked "less sure". When a reader of pictures is there, `FILE_TEXT_READER` rises and every file is read again by itself.

## How it is made
- **Reading** (`file-text.mjs`, `document-text-pdf.mjs`): PDF by page; Word by heading, and by page where Word saved its pages; Excel by sheet and row; text and CSV by line. No new library. ZIP, XML and workbooks go through the one parser there is (`file-table.mjs`). It runs in a closed process (`closed-worker.ts`, taken out of the spreadsheet reader, which uses it too).
- **Finding** (`file-text-find.ts`): `E47`, `e-47` and `E 47` are the same; `E470` and `the 47` are not it. All words must stand on one page; where none has all, the codes among them alone are looked for ("error code E47").
- **Whose** (0485): the hits first, then the rights, once for each type they are on. The search asks the same functions as the list of a record's files, then reads each record through its type's own list as the person. "More" is never said of a type of which a person sees only their own records.

## Measured in the sandbox (4 cores, PostgreSQL 16)
| What | Result |
|---|---|
| Reading a PDF of 1,000 pages in the closed process | 17 s, in the background |
| Saving a file, the added row | 0.8 ms |
| 1,000 manuals of 100 pages kept | 240 MB, of it 56 MB to search by |
| A code on one page of the 100,000; nothing found | 52 ms; 3 ms |
| A word that stands on every page | 0.35 s |

The words of the 100,000 pages were made by a program; the page around the search was not measured with them.

## Decided here, for the owner to change
- Papers our own program makes from records are not read: they may show figures that the reader of the record may not see, and what is on them stands in the records.
- To find a file by its words takes the right to open it, not only to see its name.
- Hidden sheets, rows, columns and hidden Word text are left out. Kept of one file: 8 million letters; the end of a longer one is missing, and that is stored.
- A file that kills its reader three times is left alone and marked.
- A hit in a file is "Has it in it": it never opens a record by itself.

## Not done, listed
- A person is not yet told that a file on a record was not read (a scan). The database knows it (`unseen_pages`, `why`, `cut`); saying it beside the file belongs to the list of files, after FILE-ROOM-1.
- The search box of one single list does not look in files, only "Find anything" does.
- Where a person sees only their own records of a type, the 1,000 newest files with the words are looked through, and nothing says so.
- A run of more than 60 letters without a space is kept under no word: Chinese, Japanese and Thai are not found by what stands inside a sentence.
- Work with nobody present looks in no file.
- Right-to-left scripts in a PDF come out in the order they are drawn.
- Which kinds may be ADDED is FILE-TYPES-1 and FILE-ROOM-1. Word, Excel and text are read as soon as they may be stored.

## Meets others
- FILE-ROOM-1: its 0484 and our 0485 each have a trigger on `document_versions`. Its `file_piece` may take the place of the read in `file_text_bytes`. When E1 is joined, the two tables need their answer in its list of what goes.
- `architecture-boundaries.ts` lets exactly two statements delete, both of derived words of one stored content (as the small copies of pictures have it), with a test. **For the reader to judge.**
- `sources-answer.ts`, `semantic-query-gateway.ts`: a source that answers typed words can be asked by the assistant, for every such source.

## First read: REVISE at 512ea4ac17 (`reviews/FILE-SEARCH-1-1.md`), cured
- **M1.** Through an AI employee a person could read words of files they may not open. Both are asked now; test and control.
- **M2.** The rights of every type were asked at each search. Now only of the types that have a hit, and "own records" only where the answer was cut. Measured on a design of 1.0 million letters and 26 types, on a page of its own: a word in no file 1 transaction more (405 for 404), a word in one file 8 more (277 for 269); the rights of one type 17.5 ms. With hits on 50 types that would be about 0.9 s (reckoned). The test holds the number of transactions, not the time; a design of 50 types was not built.
- Shoulds: a fault of the server is not counted against a file; the server closes the application whatever the reader does; what is left out is listed; the two deletes end with `;`.

## Second read: REVISE at 23b6f0d821 (`reviews/FILE-SEARCH-1-2.md`), cured
- **M1.** `standing-authority` names `file_text_find` and tries it with a robot. The line of the record on the neighbours was from before the cures and is put right below.
- Shoulds: who may open no file at all is answered before the words are looked for; the loop behind "more" has its test (121 files of others, one older file of their own).
- The worst case, reckoned: 50 types with a hit take about 0.9 s for a person, twice that through an AI employee, and again for each round where the answer is cut and there are types with own records. Beyond the 5 seconds the page says "could not be read".

## Controls (`test/evidence/FILE-SEARCH-1.expected-red.json`)
`file-search-an-ai-employee-asks-for-both`, `-more-is-no-hint`, `-no-paper-made-here`, `-not-when-taken-off`, `-words-go-with-the-bytes`. All five red for their reason and restored in the sandbox.
The right to see and to open files has a test and no control: it is asked twice, before the words (`file_text_opens`) and for each type (`file_text_fields`), so no single change turns it red.
Companies apart has no control: the tables' key, the function and the list of the type each hold it alone, so no single change turns it red. It has its test, page against page.

## Gates (Node 22.24.0 here, not the pinned 22.22.2; PostgreSQL 16 through fake-docker)
- PostgreSQL, run on 8dd0c4397 or on the same program and migration just before it, 0 failed: `file-search` 16 parts, `standing-authority` 15, `find-anything`, `search-places`, `form-fill`, `file-off`, `outside-door`, `document-attachments` (with the old commits fetched).
- On the same code: unit `file-text` and `source-ask`; architecture `run-commit-check`, `tenant-completeness`, `expected-red-live-target`, `file-read-core`, `general-blocks`, `one-copy`.
- **Before the cures, at 512ea4ac17, and not again:** the form-fill unit files and every unit file on sources, reports and the assistant's lists (191), the agent tests (116), `repository-hygiene`, `dependency-boundaries`. The cures touch the migration, the place, the reader's process, `main.ts` and the list of allowed deletes. Red here and not of this work: 4 parts of `dependency-boundaries` and 1 of `repository-hygiene` (`matrix lock ...`), which need a real Docker.
- Both type checks, ESLint and prettier on touched files, boundaries, `regen-shared --check`, expected-red validate: clean.
- **Not run:** the full run; the whole unit and PostgreSQL suites; pages by clicking in a browser (the search was asked over HTTP); a run by a real model; a real manual of a customer. Tried by hand beside it: five PDFs of other programs, among them Chrome and LibreOffice, four of them compared by eye with `pdftotext`.
