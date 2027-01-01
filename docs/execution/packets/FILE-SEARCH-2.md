# FILE-SEARCH-2 — a search reads scans and photos

Status: BUILT, read ACCEPT at `e446fc6acd` (third read); after it only one test and this record. Closed with the reader of files (full CI rides the batch)
CI tier: pull request
Branch `packet/FILE-SEARCH-2` from BATCH-304 (`66bb98a1c0`). Critical: rights, companies apart, a migration (0499 since BATCH-305), `ci.yml`.
The owner, 31 December 2026: "Yes, all four." Point 2: Tesseract, free, on our own server, in a closed process of its own without network; no other new software, no outside service.

**The test of RULE ZERO.** Which blocks make this? "Find anything", which every company can take in Customize, and the files any record can have (FILE-SEARCH-1). No type, trade or kind of paper is named; no new page, block, button or right. The proof runs on made-up types.

## What a person can do now
Take a photo of a type plate, add it to any record, and later type the serial number: the record is found, and under "Found in" stands `plate.jpg, page 1 (read from a picture, less sure): Serial No. SN 48-10736`. The same for a code on a page of a scanned manual. The assistant says it with the same words.
**Try it** (test sign-in): `apt-get install --no-install-recommends tesseract-ocr`, start the application with the reader on (FILE-SEARCH-1, point 6) as a service with limits, for example under `systemd-run --user -p MemoryMax=4G -p MemorySwapMax=0 -p TasksMax=400`, not as root; add `test/fixtures/file-pictures/type-plate.jpg` to a record, wait ten seconds, type `48-10736`.

## For the owner: everything new, one sentence each
1. **A program on the server: Tesseract 5.3.4** (package 5.3.4-1build5, language files 1:4.1.0-2), from the packages of Ubuntu; with the libraries it needs; nothing is fetched from anywhere else, and where it is missing a scan stays "not read" with the reason.
2. Four functions, for the login that reads files and no other: `file_pictures_take` (the next file with unread pages), `file_pictures_keep` (hands in their words), `file_pictures_back` (gives it back unread), `file_pictures_no_program` (says that this server cannot).
3. Five columns on `file_text_reads`, one index on it, and one trigger with its function: once the words of a file were read, its unread pages stand in line.
4. No new login, right, table, page, clock or setting. It runs where the reader of files runs, and opens with it (OPEN-FOUR-1).

## How it is made
- **Out of the PDF** (`document-text-pictures.mjs`, in the closed process that reads PDFs): the pictures of a page that gave no words. JPEG as it is, fax (CCITT) in a TIFF, plain points in a PNG. No new library.
- **The room** (`file-picture-room.ts`): each picture runs in a room of CODE-ROOM-1: own namespaces, no network, no right, read-only disk with the program, its libraries and languages. `code-room-walls.ts` only gave its start a name of its own (`raiseRoom`, `fillBareDisk`); its walls and tests are the same. No room is made for a service that has no limit on memory, swap and processes, or runs as root (`serviceHoldsRooms`, one function for both kinds of room).
- **Limits for each:** 40 million points, 30,000 a side, 1 GB of its own and 1.25 GB with what is shared, seen from outside every 100 ms, 60 s of work, 70 s of clock, 4 pictures a page, 2,000 pages a file.
- **What counts as read** (`file-picture-read.ts`): the program says how sure it is of each word. Under 30 of 100 a word is left out, and a reading under 50 on average is none. A photo is read in two ways, as a page and as a plate.
- **The line** (0499): words of files first, then scans, then photos; every fourth turn begins with the photos. A turn begins no page after 10 pages or 45 seconds. So a new manual waits for one turn at most: mostly under a minute, at the worst nearly nine.
- **A room that is missing or lost** is said once in the log and asked for again after five minutes.
- **Whose:** the words lie in `file_texts`, and `file_text_find` (0485, not changed) asks the rights as before. The database itself writes "less sure", whatever is handed in.

## Measured in the sandbox (4 cores, other tests beside it)
| What | Result |
|---|---|
| A full A4 page at 300 points an inch | 2.4 to 3.9 s, up to 0.5 GB |
| A photo of a type plate, 3 million points | 1.2 to 1.4 s |
| The largest picture allowed, 39.7 million points | 10 s, 485 MB |
| Finding the next file with 75,000 photos in line | 0.06 ms |
| A scan added behind those 75,000, until its code is found | 30 s for ten pages, the reader's start among them |

75,000 photos, a year's worth, take about a day and a half at 1.5 s each (reckoned).

## Decided here
- `FILE_TEXT_READER` stays 1, where the note said 2: the pages that gave no words are known, so only they are read and nothing is read twice.
- Up to 4 languages, whatever is installed; how to add one: `docs/operations/read-pictures.md`.
- CI has the program in one job, `node-suites`, at this very version. Everywhere else its test is skipped by name, never on GitHub.

## Not done, listed
- Not read: JBIG2 and JPEG 2000 in a PDF, colours of print (CMYK) as plain points, a page cut into more than 4 strips, a page of signs without a table (that is no picture). They say `unsupported`.
- A plate photographed upside down is not read; one lying on its side is. Photos taken in through the page are stored upright (FILE-ROOM-1).
- A page that has words of its own beside a picture: the words inside the picture are not read, unless it covers over half and the page has under 200 letters.
- O and 0, l and 1 are sometimes mistaken; a code read wrongly is not found by the right one.
- A language added later does not read old pictures again.
- A person is still not told beside the file that it was not read (FILE-SEARCH-1); the database knows why (`pictures_why`).
- One line for all companies: photos wait behind older photos and three turns of scans in four, whosever they are. While the scans of years are read, a new photo can wait for hours or days.
- Between two looks from outside, shared memory of a room is held by the service's own limit, without which no room is made.
- The pictures of the tests were made by a program. No real photo or scan of a customer was tried.

## The read: REVISE at 3387961482 (`reviews/FILE-SEARCH-2-1.md`), cured
- **M1.** A room for a picture was made where the service had no limit of its own. It asks now what the keeper of CODE-ROOM-1 asks, by the same function, and looks at the room from outside as that one does; a test for each refusal.
- Shoulds, all five: photos get every fourth turn; a lost room comes back; the true length of a turn is said; CI installs the program only where its test runs; turned points with a predictor and pictures that were cut off are read.

## The second read: REVISE at 8aeb66b725 (`reviews/FILE-SEARCH-2-2.md`), cured
- **M1.** A room was ended through `unshare`, which a program that was taken over can switch off. It is ended by its first process now, after its time, memory, output and at a stop, by one function for both kinds of room (`RoomEnd`); nobody waits for ever for one that was ended. A test with such a program in all four cases.
- Third read: ACCEPT. Its three shoulds, all in that test, are done.
- Shoulds, both: colours and 16-bit gray turned round are turned again (with a predictor they are read as they are); a sentence stands where it belongs.

## Controls (`test/evidence/FILE-SEARCH-2.expected-red.json`)
`file-pictures-never-sure`, `file-pictures-scans-before-photos`, `file-pictures-server-fault-not-counted`: all three red for their reason and restored in the sandbox.
Rights and companies apart have their tests here and the controls of FILE-SEARCH-1; the room has those of CODE-ROOM-1.

## Gates (Node 22.24.0 here, not the pinned 22.22.2; PostgreSQL 16 through fake-docker), 0 failed unless said
- PostgreSQL: `file-search` 19 parts, `erasing-columns`, `standing-authority`.
- The whole of `test/integration` (546) on `e446fc6acd`. With the program: `file-pictures` 12 parts (plate, eight kinds of scan, turns, refusals, a program that was taken over, a lost room, the room seen from outside, broken and hostile files, limits), two of them also as an ordinary account; `code-room` and `code-room-away`, because their walls' file was touched.
- Unit: every file that names what changed (103). Architecture: `run-commit-check`, `tenant-completeness`, `ci-tiers`, `test-reachability`, `code-room-boundary`, `evidence-on-demand`, `one-copy`, `general-blocks`, `expected-red-live-target`.
- By hand: `startFileText` on its own login with the real program, a scan behind 75,000 photos.
- Both type checks, ESLint and prettier on touched files, `regen-shared --check`, expected-red validate; the picture of the database made anew.
- Red here and not of this work: 3 of `dependency-boundaries` and 1 of `repository-hygiene` (need a real Docker), 2 of `ci-checkout` and 1 of `billing-release` (need the whole history).
- **Not run:** the full run; `check-records.sh` (needs the whole history); `file-pictures` on GitHub under the profile (written after the pattern of `code-room`, first tried there); pages by clicking in a browser.
