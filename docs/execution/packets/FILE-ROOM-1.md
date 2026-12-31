# FILE-ROOM-1 — room for files

Status: DESIGN (nothing built yet; being read)
CI tier: pending
Branch `packet/FILE-ROOM-1` from `c110f6b0bc` (BATCH-296). Critical: rights, companies apart, a migration (number provisional).

## Advice in one sentence
Files stay in our own PostgreSQL, in the table that holds them today; nothing is bought, no outside store and no new library. A shop with 75,000 photos needs about 50 GB of disk.

## Measured, 31 December, in the sandbox (4 cores, PostgreSQL 16, writes made safe on disk)
| What | Result |
|---|---|
| Photo of 12 million points, 5.0 MB, made 2000 points long | 658 to 668 KB at quality 70; 0.9 s to unpack, 0.6 s to make; small picture of 240 points 12 KB |
| 75,000 of those | 50 GB, and 1 GB of small pictures. Kept as they come: 375 GB |
| Unpacking 24 and 48 million points (`jpeg-js`) | 2.8 s and 1.0 GB; 6.7 s and 1.9 GB of memory |
| 1,000 files of 400 KB written | 1.5 s, with or without a try to compress |
| The sum of today's limit over 75,000 files | 33 to 142 ms at every upload, while others wait |
| One file of 96 MB | written in 0.5 s, whole read and digest 0.13 s, 1 MB from its middle 1 ms |
| `pg_dump` of 0.8 GB, `pg_restore`, `pg_basebackup` | 1.7 s, 3.7 s, 2.5 s |
| Check of a PDF of 48 and 99 MB (parsing alone) | 0.3 s and 0.5 s |

The photos were made by a program with the spread of detail of real ones; real ones differ. The proof at full count is owed, see D.
Reckoned from the dump, not run: 50 GB is about 2 minutes to dump and 4 to put back on this disk.

**Found: nearly every real manual is refused today, whatever its size.** `document-pdf-worker.mjs` looks for forbidden words in the raw bytes, also inside pictures. The two bytes `/A` stand there by chance: 34 times in a scan of 14 MB. It also refuses what most programs write since PDF 1.5 (`ObjStm`, `XRef`), a file saved twice (`Prev`) and any link (`Annots`, `URI`).

## RULE ZERO
Which blocks make this, and can a company build the same without us? The files field and the files of a record, which stand on every record type a company makes. No new block, no type known by name. The proof is a made-up type.

## What is built
**A. Room.** One table `platform.file_room`: for each tenant and environment the bytes it may keep and the bytes it keeps. No login reads or writes it.
1. `file_room_left` replaces the number 104857600 in all four functions that hold it now (0370 twice, 0398, and what the join brings). A trigger on `document_versions` counts, so every way in is counted, also papers and what customers send. The count is made from the stored files when the migration runs.
2. Without a row a company has 100 GiB. `staff file-room` shows it and changes it for one company: no migration, no restart. Less than it keeps is allowed; then nothing new goes in and nothing is lost.
3. Warned from 80 %: whoever may add files reads beside the field how full it is and what to do. At 100 % the refusal says the same.
4. One file: 100 MiB instead of 20. Waiting files: 400 MiB for a company instead of 40; of unsaved forms 120 MiB in all, 40 MiB a person, 20 MiB a file. A waiting manual no longer blocks forms. An upload gets time by its size.
5. The column of the bytes is stored without a try to compress, so a piece can be read without the whole.

**B. Pictures.** A photo is made at most 2000 points long, upright, without place and device, before it is scanned and stored. The browser does it first when it can: less to send, and it reads what phones make (also HEIC on an iPhone). The server does it for all that still come large. What is small enough is kept byte for byte. A small picture is made in the same go and kept in `platform.file_small_pictures`; lists show it to who may open the file, and nobody else.
The maker is the one of OUTSIDE-1-PICTURES, widened, not a second one. Public pictures are already made from the same stored file; their table holds only copies and stays.

**C. Kinds.** Word (.docx), Excel (.xlsx), text and CSV beside PDF, JPEG and PNG; without programs inside (macros), and Word and Excel of before 2007 are refused with the cure "save it as .docx". Checked in a process of its own with limits. The check of PDFs looks at the parsed objects, also in packed ones, and no longer at the bytes of pictures. Still refused: scripts, start actions, files inside, forms with programs, encryption. A design that names a new kind or more than 20 MiB needs a new reader rung.

**D. Proof at size.** 75,000 files on a made-up type: add one more, list, open, dump, put back, compare every digest and the count.

## For FILE-SEARCH-1 and E1, also on the board
- A file on a record is a row of `platform.document_versions`; its bytes are one row of `platform.document_blobs`, key (tenant_id, environment_id, owner_scope, digest). That does not change.
- What is made of a file (small picture, text) hangs on that key with `ON DELETE CASCADE`: when a file goes, it goes. No bytes are taken away today by anything; that is E2 and E3.
- `north_star_internal.file_piece(t, e, scope, digest, at, size)` is the one way for work in the background to read bytes. If files ever move, only this and the two readers for people change.

## The virus check
It stays and sees exactly what is stored. ClamAV takes 25 MB by default: the installer must set `StreamMaxLength`, `MaxFileSize` and `MaxScanSize` to 100M, or large files are refused, never let through unseen.

## Small choices, for the owner to change
1. 100 GiB for each company from the start. It is a limit, not disk that is paid at once.
2. 2000 points and quality 70. A page of paper stays readable (about 170 points an inch). The original photo is not kept.
3. The place where a photo was taken is taken off with the rest a camera writes.
4. Only the installer raises the limit, for it costs disk.

## When to move the files out of PostgreSQL
When the copies of one server no longer fit the night: about 1 TB, or some twenty shops of this size on one server. Then it is a question for the owner, for it costs money each month.

## Not decided here
Every night a whole dump of 50 GB is wasteful, for files never change. A copy that only takes what is new is the installer's to set up.
