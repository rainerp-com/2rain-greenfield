# FILE-ROOM-1 — room for files

Status: BUILT
CI tier: pull request
Branch `packet/FILE-ROOM-1` from `c110f6b0bc` (BATCH-296), with FILE-TYPES-1 (`4646c0e62e`) and through it FILE-SEARCH-1's `b3661a3fc1` and OTHER-NAMES-1's `27fede530f`. Critical: rights, companies apart, migration `0447` (number provisional). The design was read at `e97877a200`: REVISE, five musts, all cured, see below.

## In one sentence
Files stay in our own PostgreSQL, in the table that holds them today; nothing is bought, no outside store, no new library. A company keeps a year of return photos in about 50 GB.

## RULE ZERO
Which blocks make this, and can a company build the same without us? The files field and the files of a record, which stand on every record type a company makes. No new block, no type known by name. Proved on made-up types ("Repairs", "Loads").

## What a person can do now
- Add 100 MB manuals, Word, Excel, text and CSV beside PDF and pictures; PDFs as makers send them, with links and scans.
- Take photos with a phone and add them: they are made smaller before they are sent. A list shows small pictures at once.
- Read beside the field, from 80 % on, that the room fills up.
**Try it:** under "Files" of any record, or in a new files field, add a phone photo and a manual of 60 MB. A kind of file (category) that stood before keeps the kinds and the 20 MB it was made with. Open the photo: it is 2000 points long. Then `staff file-room` shows what is kept.

## FOR THE OWNER, one list, checked against migration `0447`
- Tables `file_room` (what a company may keep and keeps), `file_room_server` (the same for the whole server, one line), `file_small_pictures`. No login may read or write them.
- The application's login may run three functions more: `file_room_told` (how full, in percent, from 80 on, to who may add files there), `file_small_picture` and `file_small_picture_keep` (the small copy, to who may open the file itself).
- Nobody may run: `file_room_usual`, `file_rooms`, `file_room_left`, `file_room_count`, `file_bytes_gone`, `file_open`, `file_piece`.
- No role, no right of a person, no login more. Nothing reaches outside. Nothing is erased.
- Changed in place, one passage each: `document_publish_stage`, `contact_upload_publish`, `time_picture_possible` (ask the room), `stage_document_upload`, `contact_upload_stage` (what may wait), `record_document_scan` (a refused file gives its bytes back at once), `apply_form_documents` (it is still told as refused).
- Word, Excel, text and CSV can also come from customers by a link, where a category for customers names them. Customize itself offers customers pictures alone, as before. The four new kinds are ordinary choices, not closed parts: nothing in them posts, pays, gives a right or reaches outside.
- Command of the installer: `staff file-room [--gib N] [--server-gib N] --ruling "..."`.
**Small choices, to change if you like:**
1. A company has 100 GiB once the installer has said what the whole server may keep, and 2 GiB until then.
2. Photos are kept 2000 points long, quality 70; the original is not kept. A page of paper stays readable (about 170 points an inch). PNG stays as large as it comes, for drawings.
3. Place, device and time that a camera writes into a photo are taken out. The day a file was added is kept, as before.
4. Only the installer raises the room, for it costs disk.
5. A photo that no browser and no server here can read (HEIC outside Safari) is refused with the kinds that are taken.

## Measured, 31 December, in the sandbox (4 cores, PostgreSQL 16)
| What | Result |
|---|---|
| A photo of 12 million points, 5.0 MB | 675 KB stored, small copy 12 KB; 1.5 s |
| 24 million points | 3.6 s and 1.0 GB in a process of its own; one at a time |
| 75,000 files of 200 KB put in beside a real one | 69 s |
| One photo more, first and beside 75,000 | 0.51 and 0.64 s |
| Its small copy, made and there; the list; the photo opened | 0.45 and 0.06 s; 0.06 s; 0.10 s |
| `pg_dump` of 15.4 GB, three at a time | 98 s |
| `pg_restore` into a cluster that makes its writes safe | 160 s |
| Every digest, length and the count compared before and after | the same, 75,002 files |
| A check of a PDF of 98 MB | 0.4 s |
| A PDF of 99 MB added over HTTP, and opened | 3.8 s and 1.8 s; 0.3 and 0.4 GB of memory on top |
| The same over a line of 12 Mbit/s | 84 s in, 65 s out, the same bytes |

**Said plainly:** the number of files is that of a year; their bytes are 15.4 GB, a third of the 50 GB reckoned, for this machine has no room for three times that. By the same speed 50 GB take about 5 minutes to copy and 9 to put back; that is reckoned, not run. The photos were made by a program with the spread of detail of real ones. Again: `scripts/dev/measure-file-room.ts [files] [kilobytes]`.

## What was built
1. **Room.** Every file is counted as it comes in, by triggers, whichever way: uploads, papers, customers, whatever comes later. The sum over all files that each upload made is gone. The migration stops if a function still holds the old number.
2. **What may wait for its check:** 400 MiB a company, of it 120 for unsaved forms, 40 a person, 20 a file there; customers have 120 of their own.
3. **Pictures.** The maker of OUTSIDE-1-PICTURES, widened, not a second one; so is the maker in the browser that FILL-FROM-FILE had. Small copies are made at the first look, so every file has one, also what customers send. Public pictures are made from the same stored file, and their table stays as it was.
4. **Kinds:** `docs/execution/packets/FILE-TYPES-1.md`. A category that names a new kind or more than 20 MiB needs reader 324 (provisional). New kinds are only downloaded, never shown in the page.
5. **Clocks.** Each adds a second for each MiB: the request, the check, the way out. The staff server gives only the two ways a file comes in more than its 15 seconds. A file over 20 MiB has one place of its own in each process, so slow lines never stop photos.

## The three reads
- **Design (`e97877a200`), five musts:** customers have their own room for what waits, and a refused file gives its bytes back at once; every clock grows with the file; small photos and PNG lose their notes too; when the bytes of a row go, its small copy goes and the count falls (nothing does that today); a number for the whole server ends every room.
- **Code (`4bdd7f15fd`), one must:** the virus check, see "Not checked". Its shoulds are done: a large file on its way out has a place of its own; `staff file-room` takes its locks as an upload does; no small copy is kept after its file went; what older categories take is said above; nobody who changes a design or a right waits for a scan; of a PNG only what its picture needs is kept.
- **Difference (`46e66cc25f`), one must, in a test:** the tests of customers' links waited for a transaction the scanner no longer holds; they hold the row themselves now, with one case more. Shoulds 1, 2, 3 and 6 are done. Not 5: no test holds the large place on the way out, nor the order of locks in `staff file-room`. "A running scan holds" in 0128 and 0136 is true only for customers' statements and for local use without the scanner service.
- **Last two differences:** ACCEPT at `3c1ee173a8` and at `64a01f3f21`. In the second a small copy is emptied with its file and its line stays, so the hard-delete rule needs no exception. After it only tests, their lists and this record moved.
- **Found on the way, older than this piece:** `request-work-meter.ts` wrote every value of a query out as text to count repeats: 4.5 GB of memory for a file of 99 MB. It takes the digest of bytes now.

## What ran, in the sandbox
- **PostgreSQL, green:** `file-room` 9, `document-attachments`, `document-form-staging`, `customer-link-uploads`, `customer-link-views`, `document-templates`, `outside-pictures`, `outside-preview`, `file-off`, `time-rules-cures`, `search-places`, `migrations`, `application-grants`, `standing-authority`, `trust-substrate`.
- **Browser:** `files-dropzone-page`, green. **Unit, integration, architecture:** the 108 files that name what changed, all of architecture, and `performance-budget` on a machine at rest: green, but for cases that need Docker or the whole history of git (`ci-checkout`, `dependency-boundaries`, `repository-hygiene`, `test-lock-observability`): GitHub's.
- **On the last text:** types, lint, prettier, `regen-shared --check`, names of all controls, `file-room`. `customer-link-uploads` ran on `3c1ee173a8`; nothing it touches moved since. **Controls:** nine of our own and two of X14 whose test changed, each red for its own reason and back.

## For the join
- `0447` changes seven texts in place, so it comes after every migration that states one of them whole.
- `0447` and reader 324 are provisional. `carry_record_files` (0448 of BATCH-302) holds the old number: `taken > north_star_internal.file_room_left(...)` instead of its sums. The migration refuses until then.
- Once `program_guard_tables` stands before it, the last lines of `0447` become a plain call. OUTSIDE-1-E1 needs answers for `file_room`, `file_room_server`, `file_small_pictures`.
- `file_room_server` joins the governed list of tables without a tenant, as `workflow_start_limits` did: one line, one number.

## Not checked
- HEIC on a real iPhone, and the full run on GitHub. ClamAV itself, which is not on this machine. It leaves out what is over its limits and still answers "clean" unless `AlertExceedsMax yes` is set, so the scanner service tries it once with a harmless file and takes no file until it says so. The four lines stand in `docs/operations/staff-signin.md`.

## When to move the files out of PostgreSQL
When the copies of one server no longer fit the night: about 1 TB, some twenty shops of this size. That costs money each month and is the owner's question then. A copy each night that takes only what is new is the installer's to set up: files never change.
