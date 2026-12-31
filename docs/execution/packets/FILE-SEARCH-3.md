# FILE-SEARCH-3 — a person is told which files a search did not look into

Status: BUILT, closed with the reader of files (full CI rides the batch)
CI tier: pull request
Branch `packet/FILE-SEARCH-3` from `8751cf52ef` (FILE-SEARCH-2 on BATCH-304). Critical: rights, companies apart, a migration (0501 since BATCH-305).

**The test of RULE ZERO.** Which blocks make this? "Find anything", which every company can take in Customize, and the files any record can have. No new block, page, button or right; no type, trade or kind of paper is named. What an answer says of itself (`said`) was there for one source; now every source that answers typed words may say it. The proof runs on made-up types.

## What a person can do now
"No manual mentions E47" may be untrue where a manual was never read. Now they are told:
- **Beside the file**, in the list of a record's files: "Not searched: it is locked with a password." or "Not all of it is searched: no words could be read on pages 2 to 4."
- **Under the answer** of "Find anything", and from the assistant: "2 files on records you may open could not be read, or not all of them. 1 file on a record you may open is not read yet: search again later."
- **Where nothing reads files at all** it is said once, not beside every file.

**Try it** (test sign-in, reader on as in FILE-SEARCH-1, point 6): add a PDF with a password to any record, wait ten seconds, look at its files; then type any word in the search.

## For the owner: everything new, one sentence each
1. Two functions for the pages: `file_missed` counts, for each record, the files that were not read, and `file_missed_on` says of the files of one record which were not read and what is known of why. Both tell only of files this person may open now.
2. Two inner functions, for no login: `file_text_askers` (who must have the right: the person, or an AI employee and the person it works for) and `file_text_open_to` (whether each of them may open the files of a type).
3. One column, `missed`, worked out by the database from what the reader wrote, and one index on it.
4. No new login, right, table, page, clock or setting.

## Whose
- **Only files this person may open**, asked by the same functions as the words of files (0485). Who may open none gets no row, so no number and no sentence.
- **Of a type of which they see only their own records** the list of that type is asked, as them, which records are theirs. If that list cannot be read, nothing is said of the type here.
- **An AI employee** is told only what the person who asks may open too.
- Not counted: files that were taken off, files on archived records (the search does not find those), papers made here from records.

## The words
- Not read yet, could not be read, and "pictures cannot be read here" (the program is missing, a matter for whoever runs the system) are three different sentences.
- A photo or a page without words is no fault and is not told.
- Above 100 it says "More than 100".
- Where nothing was found and something was left out, the page says "Nothing found in what was searched." and no longer "Nothing found that you may open."

## Found room, not raised
The count rides in the transaction that looks for the words, so a search asks for no transaction more. Which types a person sees only their own records of was asked again before; now the answer is used that the rights to the search had already given.
Measured in the sandbox beside other tests (27 types, a design of 1.05 million letters), on a page of its own: a word in no file 1 transaction more (414 for 413), a word in one file 8 more (286 for 278), as before this piece. The count of what was not read takes about 30 ms with unread files on one type; the rights of each further type with unread files take about 25 ms more (reckoned). Where nothing was ever read, the first type that gives an answer ends the count.
The count has one second of its own. Where it fails or takes longer, what was found is told all the same, with "Whether every file was searched could not be read just now."

## Also done, from the last read of FILE-SEARCH-1
- A test: a person who may see files everywhere and open them in one company alone is told nothing of a file on a shared record. With it the control `file-search-needs-the-right-to-open` is back.
- The control `file-search-more-is-no-hint` claims first what it turns red.

## Not done, listed
- Of each kind the 1,000 newest unread files of a company are looked at, and where a person sees only their own records of a type, its 200 newest records with unread files. With more than that the number can be too small, and nothing says so.
- "Nothing reads files" is known by no file ever having been read on this server. A reader that is turned off later leaves new files at "not read yet".
- A search for one or two letters looks in no file, and says nothing of files.
- The search box of one single list does not look in files (FILE-SEARCH-1), and says nothing of it.

## Controls (`test/evidence/FILE-SEARCH-3.expected-red.json`)
`file-missed-own-records-only`, `file-missed-ai-employee-asks-for-both`, `file-missed-not-when-taken-off`, and in FILE-SEARCH-1 again `file-search-needs-the-right-to-open`.
All four red for their reason and restored in the sandbox; the first, third and fourth at `9b43df096a`, the second after its text was put right (at first the mutated migration was refused as a whole, so it had proved nothing).

## The read: ACCEPT at 9b43df096a (`reviews/FILE-SEARCH-3-1.md`), no musts, four shoulds
- Done after it: 1 (the count ends early where nothing was ever read), 2 (a failed count does not lose what was found, with a test), 4 (a test: an AI employee whose person sees only their own records). This difference was read again: ACCEPT at `0982146b3b` (`reviews/FILE-SEARCH-3-2.md`), no musts. Its two small shoulds are on the board (`open file-search-3-small`).
- Not done: 3, "at least" before a number that was cut. That there is more may be of files this person may not open, and then it would be the hint that is not to be given.

## Gates
On Node 22.22.2 and PostgreSQL 16 through fake-docker, 0 failed unless said.
- PostgreSQL, on the last change of the program: `file-search` 22 parts, `find-anything` 24, `search-places` 8. Before the shoulds: `standing-authority` 15, `program-door` 28, `erasing-columns` 1, `file-off` 14, `file-room` 10, `stock-trace-hold` 17, `document-attachments` 26, `role-choices-files` 9, `other-names-rights` 6.
- Unit: the 50 files that name what changed (491; two of them needed older commits and were green once those were fetched). `document-http` 8; `surface-data-binding` 180, its recorded pages made anew: only the new script and the name of the style file differ.
- Browser: `files-dropzone-page` 9, with the Chromium of the machine.
- Architecture: `repository-hygiene`, `run-commit-check`, `tenant-completeness`, `expected-red-live-target`, `general-blocks`, `one-copy`, `dependency-boundaries`, `file-read-core`, `test-reachability`. Red here and not of this work: 4 parts named `matrix ...`, which need a real Docker.
- Both type checks, ESLint and prettier on touched files, `regen-shared --check`; the picture of the database made anew, nothing older in it changed.
- **Not run:** the full run; the whole unit, agent and PostgreSQL suites; a run by a real model; the real reader beside the pages (the tests hand its answers in).
