# OUTSIDE-1-PICTURES — small pictures for people outside

Status: BUILT
CI tier: pull request

## FOR THE OWNER, one sentence each, checked against migration `0397_outside_pictures.sql`
- New table `outside_pictures`: the small copies, each by the picture it was made of, or why there is none; no login may read or write it.
- The visitor's login (no password, no process uses it) may run `outside_picture`: the small copy of one picture that an open page shows.
- `outside_records` and `outside_record` now say beside a record which of its pictures are there to be asked for, by the words over it and a name without words.
- The clean-up login of the staff worker (`north_star_workflow_worker`) may run `outside_picture_due`: it takes away copies nobody may see any more, and gives
  one picture that has none yet. **So this login can now read the originals of pictures that a page shows, and of no other.**
- The same login may run `outside_picture_keep`: it writes down the copy, or why there is none, if that very picture is still to be shown.
- The staff login may run `outside_picture_preview`: the same copy for a person who may open the file itself.
- The job `watchOutsidePictures`, every 5 seconds beside the staff worker, does both; it holds one more connection (3 instead of 2).
- The role that reads record tables for outside (cannot sign in) owns one more reader, `outside_which`: which of these records a view shows. For the worker alone.
- `outside_originals`, `outside_copies`, `outside_picture_marks`, `outside_picture_window`, `outside_pictures_wanted`: parts of the above, no login may run them.
- Changed: `outside_sorted`, `outside_reads`, `outside_place`, `outside_window` and the words an owner signs know a picture. Nobody gets a right by that.
- No right of a person or a role in a company changes. No login gets more than what is named here.
- **What a visitor could see:** a JPEG of at most 800 points a side, of a record that is shown, in a field that this view shows, of an open door for everyone.
- **What never goes out:** the file itself, its name, size and time, and all that a phone writes into it: place, device, time, comment, colour profile, preview.
- Still closed: no password, no process, no page, no address; and without the installer's word `outsideDoor` nothing goes out and no copy is made.
- **RULE ZERO.** Which blocks make this, and can a company build the same without us? "Show outside" with a files field for one picture, as Customize offers it
  already. No new block. Nothing names a record type, page or trade; proved on made-up types.

## What stands
1. **The copy** (`small-picture-worker.mjs`): made from the points alone, in a process of its own without login, settings or database, with limits on memory
   (1.5 GB of addresses), work (20 s) and waiting (40 s). The stored turn is applied. JPEG by `jpeg-js`; ordinary PNG by a reader of our own with node's zlib;
   see-through becomes white. A file states its size first: over 20 MB, 16 million points or 64 MB unpacked is refused before anything is unpacked.
2. **Hostile files** give a reason (`kind`, `broken`, `large`), once, and hold up nobody. No transaction is open while points are worked on.
3. **A change counts with its commit:** each question looks for the picture that stands there now and finds only the copy of that very one. So also for a picture
   that is taken off, two in one field, a file its field takes no more, a record archived, merged, out of its stage or without its yes, and a door that closes.
4. **Old copies are gone within a minute** while the worker runs: each look takes them away first, and one look makes one copy, at most 40 seconds.
5. **The yes:** a picture is an item with a digest that holds the field and the kinds of files it takes, and it rests on the right to see and open files. The
   terms say "Site picture (the picture, as a small copy without place and device)", and that another picture on a record is seen without another yes.
6. **The preview** shows the small copy or why there is none. The file itself is not shown there any more.

## Where the design was left, and why
- Copies are made for open doors, and for one an owner wrote down in the last hour: they see the copies before the passkey. Before that the preview says "Not made yet".
- A door that is dark only until its new design is checked keeps its copies for that minute; nobody can read them meanwhile.
- A visitor asks with a name made of the field's ID and not with the ID, which keeps words a field once had.
- Not made small, and staff are told: PNG in several passes or that moves, JPEG of four colours or more than 8 bits.
- For the customers' pages a picture can be signed, and no copy is made until piece 6 has a reader for them.
- **Beside it:** a list of a record's pictures no longer works out the record's totals. It waited for tables it does not need, and "Close now" with it.

## Times and memory, in the sandbox
- A photo of 12 million points: 1.1 to 1.7 s and 283 MB in its own process (468 MB when its colours are stored in full); a PNG of that size 1.2 s and 160 MB.
  A JPEG of 16.7 million points full of noise is refused at the limit of memory, as `large`. The worker holds only the file itself.
- 5,000 records with a picture, half shown: one picture 7 ms (worst 21), a page of 24 with marks 21 ms (worst 30; without pictures 15), a look of the worker 0.33 s.

## Tests and controls
- **PostgreSQL, on `32cb8033e8`, 52 files, 493 cases, all green:** `outside-visitor` 24, `outside-door` 33, `outside-door-clicks`, `outside-preview` 30,
  `outside-former-costs` 4, `application-grants`, `migrations`, `trust-substrate`, `role-reads` 3 files, storage and materializer 14, the worker's own 12, files of a
  record 14. After it no program code changed. `outside-pictures` 13 and `outside-door-clicks` again on `ed22f18353`: a real browser and passkey, the tables of an
  installation, the worker's own login, and a photo that stands upright in the preview.
- **Unit and integration, on `ed22f18353` and `cc2a9b0e32`:** `small-picture` 6, `outside-door` 9, `document-http`, `staff-services`, and 95 more files
  that read what changed. `merge-points-at` asked what a merge does with a small copy, and now has its answer.
- **12 controls `outside-pictures-*`**, each red for its own reason alone and green when restored, on `0bc5c7c127` to `ed22f18353`: `-this-view-shows-this-field`,
  `-record-is-shown`, `-record-of-the-company`, `-file-of-the-company`, `-worker-company`, `-asked-after-the-read`, `-isolation`, `-digest-of-the-original`,
  `-copies-are-taken-away`, `-no-login-more`, `-limit-before-unpacking`, `-points-alone`. The 19 older ones that now quote `0397`: the same.
- **Quick checks on `ed22f18353`:** both parts of the types, eslint, prettier, `regen-shared --check`, `check-expected-red.sh`, the check of the schema. The picture of a
  fresh installation did not change.
- **Architecture, 54 files:** green but for the six that need a real Docker or a user who is not root, the same as in the visitor's record. Changed there: the worker's
  one statement may delete a small copy, and an address names by whose pages a picture is looked at.
- **Red before this packet, left as it is:** `web-surface-hex-literal-ratchet`, six cases, for three colours in `outside-page.ts` from the page's own packet.

## What the next pieces must know
- **Lines and linked records** will replace `outside_reads`, `outside_place`, `outside_sorted`, `outside_window` and the terms: start from the texts in `0397`,
  not `0395`/`0396`. `outside_read` is untouched. 19 older controls now quote `0397`. `outside_which` repeats the condition of `outside_read`: change both.
- **Piece 6** adds its audience in `outside_pictures_wanted`, and `customer_picture` beside `outside_picture_window`.
- **Slice 6** lets a browser keep a picture five minutes at most, and its limit for an address must count pictures.
- **Seen, not changed:** the upload refuses many photos of 12 million points, for the check there may use 96 MB. This maker allows more; the upload's limit is the owner's.

## Not checked
- The full combination run: GitHub's. 14 files about papers, statements and sending: they read a record's files by a way that did not change.
- A worker killed by the machine itself was tried as work that fails and as work called off, not by pulling a process.
- Copies are not counted in the 100 MB of files a tenant may keep. Colours of a photo with a wide profile may look a little paler.
