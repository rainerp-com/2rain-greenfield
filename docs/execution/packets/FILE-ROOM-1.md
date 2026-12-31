# FILE-ROOM-1 — room for files

Status: BUILT, being read
CI tier: pull request
Branch `packet/FILE-ROOM-1` from `c110f6b0bc` (BATCH-296), with FILE-TYPES-1 (`340c7286e8`) and through it FILE-SEARCH-1's `b3661a3fc1` and OTHER-NAMES-1's `27fede530f`. Critical: rights, companies apart, migration `0447` (number provisional). The design was read at `e97877a200`: REVISE, five musts, all cured, see below.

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
- Word, Excel, text and CSV can also come from customers by a link, where a category for customers names them. Customize itself offers customers pictures alone, as before.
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

**Said plainly:** the number of files is that of a year; their bytes are 15.4 GB, a third of the 50 GB reckoned, for this machine has no room for three times that. By the same speed 50 GB take about 5 minutes to copy and 9 to put back; that is reckoned, not run. The photos were made by a program with the spread of detail of real ones. Again: `scripts/dev/measure-file-room.ts [files] [kilobytes]`.

## What was built
1. **Room.** Every file is counted as it comes in, by triggers, whichever way: uploads, papers, customers, whatever comes later. The sum over all files that each upload made is gone. The migration stops if a function still holds the old number.
2. **What may wait for its check:** 400 MiB a company, of it 120 for unsaved forms, 40 a person, 20 a file there; customers have 120 of their own.
3. **Pictures.** The maker of OUTSIDE-1-PICTURES, widened, not a second one; so is the maker in the browser that FILL-FROM-FILE had. Small copies are made at the first look, so every file has one, also what customers send. Public pictures are made from the same stored file, and their table stays as it was.
4. **Kinds:** `docs/execution/packets/FILE-TYPES-1.md`. A category that names a new kind or more than 20 MiB needs reader 324 (provisional). New kinds are only downloaded, never shown in the page.
5. **Clocks.** Each adds a second for each MiB: the request, the check, the way out. The staff server gives only the two ways a file comes in more than its 15 seconds. A file over 20 MiB has one place of its own in each process, so slow lines never stop photos.

## The five musts of the design's read
1. Customers have their own room for what waits; a refused file gives its bytes back at once. Tested with 130 MiB of staff files waiting.
2. All clocks named above; tested that a file may be slow and nothing else may. A real 100 MiB file over a slow line was not run.
3. Small photos and PNG lose their notes too; tested large, small, turned and with something behind the end.
4. When the bytes of a row go, by emptying or deleting, its small copy goes and the count falls; tested by emptying, which nothing does today. FILE-SEARCH-1 has its own trigger for the text.
5. A number for the whole server ends every room; without it a company has 2 GiB.
**Its shoulds:** done are 1 (said above), 2, 3, 4, 5 (PNG stays), 6, 7, 8, 9, 10. Of 3: one large place for each process, not for each company.

## The read of the code at `4bdd7f15fd`: REVISE, one must
The virus check, as above. All six shoulds are done: a large file on its way out has a place of its own; `staff file-room` takes its locks as an upload does; no small copy is kept after its file went; what older categories take is said above; nobody who changes a design or a right waits for a scan; of a PNG only what its picture needs is kept.

## For the join
- `0447` changes eight texts in place, so it comes after every migration that states one of them whole.
- `0447` and reader 324 are provisional. `carry_record_files` (0448 of BATCH-302) holds the old number: `taken > north_star_internal.file_room_left(...)` instead of its sums. The migration refuses until then.
- Once `program_guard_tables` stands before it, the last lines of `0447` become a plain call. OUTSIDE-1-E1 needs answers for `file_room`, `file_room_server`, `file_small_pictures`.
- `file_room_server` joins the governed list of tables without a tenant, as `workflow_start_limits` did: one line, one number.

## Not checked
- ClamAV itself, which is not on this machine. It leaves out what is over its limits and still answers "clean" unless `AlertExceedsMax yes` is set, so the scanner service tries it once with a harmless file and takes no file until it says so. The four lines stand in `docs/operations/staff-signin.md`.
- HEIC on a real iPhone. The full run on GitHub.

## When to move the files out of PostgreSQL
When the copies of one server no longer fit the night: about 1 TB, some twenty shops of this size. That costs money each month and is the owner's question then. A copy each night that takes only what is new is the installer's to set up: files never change.
