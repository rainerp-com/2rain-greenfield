Verdict: REVISE
3387961482131c362995430a90ab980b24d376fa

Read: the difference 66bb98a1c0..3387961482, by git only. Nothing was run; what the record says was run or was red is taken as written.

**In short:** the store, the rights, companies apart and the controls are right, and RULE ZERO is kept. One must: the room for pictures opens on a server where the limit that holds its memory is missing. The room for programs refuses there.

## Musts
**M1. A room for a picture is raised without the limit on memory that its walls count on.**
- `raiseRoom` limits memory with `--data`, for each process. That counts private memory only. Memory that processes share is not counted: neither the old kind (System V, still on in a room before Linux 6.9; Ubuntu 24.04, the server of the installer's page, started with 6.8) nor plain shared memory, which is there on every version.
- CODE-ROOM-1 knows this. `code-room-server.ts` says "only the server can, around the whole service", and `startCodeRoom` does not start without a limit on memory, swap and processes, nor as root. The head of `code-room-walls.ts` leans on it: "the service's limit on memory, without which the keeper has already refused".
- Its keeper also looks at the resident memory of each room from outside every 100 ms, "it counts shared memory too" (`ROOM_LIMITS.residentMegabytes`), and ends a room over it. The room for pictures has no such look either.
- `openPictureRoom` asks none of this. It checks the version of Linux and `tesseract --version`, and opens. `MemoryMax=4G` is a line of the installer's page and nobody checks it. The setup that OPEN-FOUR-1 writes today (`staff files`, 5ee851f87b) names no limit at all, so there the reader would run without one.
- The harm: an ordinary broken picture is held. A picture made to take over the program (the reason there is a room) can fill the memory of the whole server until the kernel ends processes, and the database may stand on that server. The order was: memory held for each, and proof that a hostile file ends its own process and nothing more. The record says "held only by the service's own limit, as for CODE-ROOM-1"; there it is a condition, here it is advice.
- **Cure:** `openPictureRoom` asks `groupLimits()` as the keeper does (memory, swap, processes) and refuses root, on every version of Linux, each with a `RoomWallsMissing` that names what to set. Pictures then stay "not read" with the reason, and the words of files are read as before. One function for both callers, so that they cannot part again. A test for each refusal; the test on GitHub runs under limits already, and in the sandbox it takes a seam. Put `TasksMax` and `MemorySwapMax` on the installer's page as conditions, and put the sentence of the record right.

## Shoulds (none holds up the join)
1. **A photo waits behind every page of every scan, of all companies.** The order is scans first, always. 1,000 scanned manuals of 100 pages at 3 s a page are 3.5 days in which no photo of a type plate is read, for anybody; one scan of 2,000 heavy pages is enough to hold them long. The record only names the other way round (many photos, never manuals). Cure: every few turns one goes to the oldest photo; or at least say it in the record and to the owner before the old files are read.
2. **A room that is lost comes back only with a restart.** `room` in `startFileText` is opened once. If that fails for a passing reason, pictures stay unread until a restart. If its folder under the temporary folder goes later (some servers clear it by age, and a read-only disk does not renew the time of last use), every picture goes back to the line and `FILE_TEXT_READER_FAILED` is written each second. Cure: on `RoomWallsMissing` close the room and open a new one, not more often than every few minutes.
3. **"10 pages or 45 seconds a turn" is when no further page is begun, not the end.** By the numbers in the code a turn can last nearly nine minutes: twice 120 s to take the pictures out, then four pictures of 70 s. A new manual can wait that long. Say so in the record.
4. **CI installs the program in every run of `node-suites`,** also where neither the integration tests nor this file is run, and a package server that is away turns a required job red. Cure: the condition of the step "Run integration tests", or this file among the selected ones.
5. **Plain points in a PDF, two small gaps.** `Decode [1 0]` together with a PNG predictor is not turned round. A Flate picture that was cut off is `damaged`, for `inflateSync` throws before `filled` can fill the rest; the text reader uses `Z_SYNC_FLUSH`. Cure both or list them.

## Looked at and right
- **RULE ZERO:** pages of any file on any record; no type, trade, page or button named; the test runs on made-up types.
- **Migration 0498 against the owner's list:** four functions for one login, each asks `file_reader_only`; the trigger with its function; five columns and one index. No older function is stated anew. All are taken from PUBLIC. The list is complete. It could add that the package brings its own libraries of the system with it.
- **Whose words:** they hang on the same bytes in the same company; `file_text_find` is not changed and asks as before. `sure` is written `false` by the database whatever is handed in. A page can only be handed in if it was asked for, under a ticket that still runs.
- **Erasing:** the row goes when the bytes go, the words with it, and a turn under way then finds no ticket and writes nothing.
- **Two at once, a stop in the middle:** `SKIP LOCKED` and one ticket for both lines; a reader that dies counts, three times; a fault of the server does not; a stop gives the file back. The longest turn ends before the ten minutes.
- **`code-room-walls.ts`:** the arguments, their order, the disk and the limits of the code room are what they were; only the names are new. No control of CODE-ROOM-1 pointed at a line that moved.
- **`closed-worker.ts`:** the change keeps "ended by a limit" apart from "never started". Every control on it, and on `ci.yml`, still finds its text once.
- **From outside:** the sides are checked before the program sees a picture; what is no picture never reaches it (it would take it for a list of files); unpacking is limited in the closed worker.
- **The three controls:** each text stands once in the file, and each goes red at the sentence it names.

## At the join
- The number 0498; it must come after 0485 and 0486.
- OPEN-FOUR-1 writes in `staff-signin.md` "A scan or a photo has no words yet" and names no limits and no profile for `staff files`. With this piece it must link to `read-pictures.md`, and the unit needs what M1 asks for.
- `file-pictures.test.ts` has never run on GitHub. It belongs in the early check, with `code-room`, `file-search`, `erasing-columns` and `standing-authority`.

## For the owner
- As the record lists it. New to say: old scans are read before any photo (should 1), and pictures are read only where the service has its limits (M1).
