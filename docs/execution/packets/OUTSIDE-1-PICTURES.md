# OUTSIDE-1-PICTURES — small pictures for people outside

Status: BUILT
CI tier: pull request

## FOR THE OWNER, one sentence each, checked against migration `0411_outside_pictures.sql`
**The list that counts is the one in `OUTSIDE-1-NEXT.md`, for the whole batch, with the final numbers `0408` to `0412`.** This one says what stood here when this piece was read.
- New table `outside_pictures`: the small copies, each by the picture it was made of, or why there is none; no login may read or write it.
- The visitor's login (no password, no process uses it) may run `outside_picture`: the small copy of one picture that an open page shows.
- `outside_records` and `outside_record` now say beside a record which of its pictures are there to be asked for, by the words over it and a name without words.
- The clean-up login of the staff worker (`north_star_workflow_worker`) may run `outside_picture_due`: for one door, at most ten pictures that have no copy yet. **So this login can read the originals of pictures that a page shows, or would show, for an hour after an owner prepared it, and of no other.**
- The same login may run `outside_picture_keep`: it writes down the copy, or why there is none, if that door still shows that very picture.
- The same login may run `outside_picture_gone`: it takes away copies of one company that nobody may see any more, going through 500 at a time; it gives no picture.
- **Whoever opens a page with a picture needs the right to see and open files, and losing it closes the page.**
- The staff login may run `outside_picture_preview`: the same copy for a person who may open the file itself.
- The job `watchOutsidePictures` beside the staff worker does these; it holds one more connection (3 instead of 2) and rests ten times as long as it worked.
- The role that reads record tables for outside (cannot sign in) owns one more reader, `outside_which`: which of these records a view shows. For the worker alone.
- `outside_originals`, `outside_copies`, `outside_picture_marks`, `outside_picture_window`, `outside_picture_door`, `outside_picture_places`, `outside_pictures_wanted`: parts of the above, no login may run them.
- Changed: `outside_sorted`, `outside_reads`, `outside_place`, `outside_window` and the words an owner signs know a picture. Nobody gets a right by that.
- No right of a person or a role in a company changes. No login gets more than what is named here.
- **What a visitor could see:** a JPEG of at most 800 points a side, of a record that is shown, in a field that this view shows, of an open door for everyone.
- **What never goes out:** the file itself, its name, size and time, and all that a phone writes into it: place, device, time, comment, colour profile, preview.
- Still closed: no password, no process, no page, no address; and without the installer's word `outsideDoor` nothing goes out and no copy is made.
- **RULE ZERO.** Which blocks make this, and can a company build the same without us? "Show outside" with a files field for one picture, as Customize offers it already. No new block. Nothing names a record type, page or trade; proved on made-up types.

## What stands
1. **The copy** (`small-picture-worker.mjs`): made from the points alone, in a process of its own without login, settings or database, with limits on memory (1.5 GB of addresses), work (20 s) and waiting (40 s). The stored turn is applied. JPEG by `jpeg-js`; ordinary PNG by a reader of our own with node's zlib;
   see-through becomes white. A file states its size first: over 20 MB, 16 million points or 64 MB unpacked is refused before anything is unpacked.
2. **Hostile files** give a reason (`kind`, `broken`, `large`), once, and hold up nobody. No transaction is open while points are worked on.
3. **A change counts with its commit:** each question looks for the picture that stands there now and finds only the copy of that very one. So also for a picture that is taken off, two in one field, a file its field takes no more, a record archived, merged, out of its stage or without its yes, and a door that closes.
4. **Out of reach at once, with the commit.** The row of the copy, which no login may read, is taken away later: see Times.
5. **The yes:** a picture is an item with a digest that holds the field and the kinds of files it takes, and it rests on the right to see and open files. The terms say "Site picture (the picture, as a small copy without place and device)", and that another picture on a record is seen without another yes.
6. **The preview** shows the small copy or why there is none. The file itself is not shown there any more.

## Where the design was left, and why
- Copies are made for open doors, and for one an owner wrote down in the last hour: they see the copies before the passkey. Before that the preview says "Not made yet".
- A door that is dark only until its new design is checked keeps its copies for that minute; nobody can read them meanwhile.
- A visitor asks with a name made of the field's ID and not with the ID, which keeps words a field once had.
- Not made small, and staff are told: PNG in several passes or that moves, JPEG of four colours or more than 8 bits.
- For the customers' pages a picture can be signed, and no copy is made until piece 6 has a reader for them.
- **Beside it:** a list of a record's pictures no longer works out the record's totals. It waited for tables it does not need, and "Close now" with it.

## Times and memory, in the sandbox
- A photo of 12 million points: 1.1 to 1.7 s and 283 MB in its own process (468 MB when its colours are stored in full); a PNG of that size 1.2 s and 160 MB. A JPEG of 16.7 million points full of noise is refused at the limit of memory, as `large`. The worker holds only the file itself.
- For a visitor, 5,000 records, half shown: one picture 7 ms (worst 21), a page of 24 with marks 21 ms (worst 30; without pictures 15).
- **The worker, 100,000 records, 50,000 shown with a picture, three doors of three companies** (`scripts/dev/measure-outside-pictures.ts`, with 20,000 closed doors):
  - before the cure a look took 39.7 s with nothing changed, about 38 s of it the delete, and one keep 1.3 s;
  - now, half of the times under and the longest: missing pictures 5 and 17 ms (6 and 41 while some are missing), through 500 copies 40 and 72 ms (1 and 85 when all go), keep 4 and 9 ms;
  - with 300,000 records the same: 6 and 19 (7 and 113), 52 and 70 (1 and 58), 4 and 8 ms.
- **One look** is one door with 500 files and one company with 500 copies, about a tenth of a second, then a rest of ten times that, and 5 s when it found nothing.
- **A row nobody may see goes** with the next look in a shop of one company (5 s), and within 100 looks at the size above: 8 to 9 minutes.
- **A new picture is there** within 3 looks (15 s) at one small door, one look for each field with pictures, and at the size above within 249 looks: up to 21 minutes. A company that shares its tenant with a larger one goes past the larger one's files too. A shorter rest is the only simple way to less; it costs load.
- **The first 50,000 copies** (reckoned): photos of 12 million points take 1.4 to 1.9 s each, so about a day; of 2 million 0.4 to 0.5 s, about 8 hours. One look hands over up to ten pictures (20 MB together, none begun after 10 s), one worked on at a time; one for each look would take some 6 hours more.
- A change that alters the table of the records came through in 37 ms at most while looks ran without any rest; a look waits for a table 1 s at most.

## The cure after the read (REVISE at `19913401e9`)
- **keep** asks for its door, record, field and original alone. **Two deletes** find their rows by keys: for a company whose doors show no such field, and by equal keys.
- **Where it stands** the worker keeps in memory: the simplest, and lost it does no harm, for each door only begins again. The place says where to look and nothing more; whatever is handed in, only pictures a door shows come out. Doors take turns, and each goes on at its own place.
- **A copy whose record, field, view or door is gone** is found because the copies themselves are gone through, in the order of their key.
- **A door in error** is told once by its number and its ID, the others go on, and it is asked again at its next turn. Its company's copies stay until it answers.
- **Index:** one on `outside_doors`, our own table (20,000 closed doors made a look 0.1 s longer without it). None on records or files.

## Tests and controls
- **PostgreSQL, 17 files, all green, 16 of them on `150d17ae22`:** `outside-visitor` 24, `outside-door` 33, `outside-door-clicks` 1, `outside-preview` 30, `application-grants` 4, `migrations` 10, `trust-substrate` 3, `customize-busy-table` 1, `module-storage-` `go-live-lock-wait` 3, `in-flight-guard` 16, `lock-order` 4, `staff-housekeeping` 7,
  `staff-worker-link` 2, `-w2` 1, `staff-worker-wake` 1, `tasks-survive-staff` 9; `outside-pictures` 17, on `8dd8dc2d1a` (131 MB) and nine times before it. Two of its tests counted looks wrongly and were red by chance on the way; cured in the tests. After `150d17ae22` only that file changed.
- **Unit, on `150d17ae22`:** `small-picture` 6, `staff-services` 15, `outside-door`, `merge-points-at`, `declare-document-email-customize`. Before the cure, 52 files of PostgreSQL and 95 more.
- **19 controls `outside-pictures-*`.** New, each red for its own reason alone and back, on `12b1dd3719` and `dc1d465e1a`: `-keep-asks-the-original`, `-keep-asks-the-record`, `-place-shows-nothing-more`, `-ceiling-of-files`, `-ceiling-of-copies`, `-one-door-set-aside`, `-rest-after-a-look`. Again: `-copies-are-taken-away`, `-no-login-more`, `-worker-company`. The other 9 quote no changed line.
- **Quick checks:** both parts of the types, eslint, prettier, `regen-shared --check`, `check-expected-red.sh`, the check of the schema. **Architecture, 6 files that name what changed:** green but for four cases that need a real Docker.
- **Red before this packet, left as it is:** `web-surface-hex-literal-ratchet`, six cases, for three colours in `outside-page.ts` from the page's own packet.

## What the next pieces must know
- **Lines and linked records** will replace `outside_reads`, `outside_place`, `outside_sorted`, `outside_window` and the terms: start from the texts in `0398`, not `0395`/`0396`. `outside_read` is untouched. 19 older controls now quote `0398`. `outside_which` repeats the condition of `outside_read`: change both.
- **At the join after DOOR-1** 0398 also ends with `SELECT north_star_internal.program_guard_tables()`, since it makes a new table.
- **Piece 6** adds its audience in `outside_picture_door`, and `customer_picture` beside `outside_picture_window`.
- **Slice 6** lets a browser keep a picture five minutes at most, and its limit for an address must count pictures.
- **Seen, not changed:** the upload refuses many photos of 12 million points, for the check there may use 96 MB. This maker allows more; the upload's limit is the owner's.

## Not checked
- The full combination run: GitHub's. 14 files about papers, statements and sending: they read a record's files by a way that did not change.
- A worker killed by the machine itself was tried as work that fails and as work called off, not by pulling a process.
- Copies are not counted in the 100 MB of files a tenant may keep. Colours of a photo with a wide profile may look a little paler.
