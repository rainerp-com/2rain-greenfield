Verdict: REVISE
4bdd7f15fd549dcc01b91fade587aacbd055012f

Read: what FILE-ROOM-1 wrote, from c110f6b0bc, by git only. Nothing was run. The check of files, the text out of files and the search places were not read here.

**In short:** good work, one small must. RULE ZERO holds: the files field and the files of a record, for every type, no type named, proved on made-up types. The five musts of the design are cured in code, each traced below. Rights and companies apart hold: the small copy is given by the same function that opens the file, and no login reaches the new tables.

## Must
1. **A large file can pass the virus check without being looked at, and the page of the installer says it cannot.** `docs/operations/staff-signin.md:198` and the record ("without them large files are refused, never let through") are true only for `StreamMaxLength`: over that, clamd answers an error and we refuse. `MaxFileSize`, `MaxScanSize` and the time of a scan work the other way: what is over them is skipped, and clamd still answers `stream: OK` unless `AlertExceedsMax yes` is set. `contact-document-scanner.ts` takes that answer as clean. So who raises `StreamMaxLength` alone, on a clamd whose `MaxFileSize` is 25M, gets every file of 26 to 100 MiB marked clean unread. With all three numbers set as the page says, a Word, Excel or PDF file that unpacks to more than 100 MB is still looked at in part only, and called clean. Until now 20 MiB a file kept most of this away.
   Cure: the page names `AlertExceedsMax yes` as the fourth line and says why; `MaxScanSize` is not told to be 100M where the program's own number is higher; the two sentences are put right. A refusal then comes as `Heuristics.Limits.Exceeded... FOUND`, which the scanner already takes as not clean. Better still: the scanner asks once at its start with a harmless file over the limit, and does not start when the answer is OK.
   *How sure:* this is ClamAV's documented behaviour as I know it; its manual could not be opened from here. `man clamd.conf`, the entries `MaxFileSize` and `AlertExceedsMax`, settles it in a minute.

## The five musts of the design
1. Customers' own room: cured. `contact_upload_stage` counts only what customers wait with; `record_document_scan` gives the bytes of a refused file back, and `lock_document_scan`, `stage_document_upload` and `apply_form_documents` still say "refused". Tested with 130 MiB of staff files.
2. Clocks: cured in code for the request, the worker, the scanner's client and the way out. The 25 s for one database statement in the scanner and 10 s in the contact service stay; the first is not the scan itself, the second meets 20 MiB files. A real 100 MiB file, in and out, was not run, and the record says so: run it once before a company is promised 100 MB.
3. Notes in small photos: cured, large, small, turned and behind the end.
4. What is made of a file goes with its bytes: cured, by emptying or deleting, and never counted off twice.
5. A number for the whole server: cured; 2 GiB for each company until it is said.

## Shoulds
1. **Two slow downloads stop everybody's.** `document-http.ts`: uploads over 20 MiB got a place of their own, downloads did not. `reads` has two places for each process, for all companies, and each may now be held 130 seconds instead of 30. Two people who open a manual over a slow line, and everyone else reads "File transfers are busy". Give large downloads their own place, once the size is known, as for uploads.
2. **`staff file-room` can end somebody's save.** With `--gib` it writes the line of `file_room` first and takes the lock `documents:` after it; every upload takes them the other way round. The two wait for each other and PostgreSQL ends one, perhaps the upload. Take the lock first (`staff-file-room.ts`, before the two INSERTs).
3. **A small copy can come after its file went.** `listPicture` makes it with no transaction open and keeps it afterwards; `file_open` does not ask whether the bytes are still there. When they were emptied in between, the copy stays for good. Nothing empties today: let `file_open` ask `bytes IS NOT NULL` with the row held, before E1 is joined. Also for E1: the same bytes added again after an emptying count once, though every older version points at them again.
4. **Fields that are there keep the old kinds.** A category names its kinds and its 20 MiB, and no change in Customize alters a category. So "add a manual of 60 MB on any record with a files field" is true for a field without categories or a new one. Say so in "Try it", and put "change what a category takes" on the board as a general block.
5. **A check may hold two locks for two minutes.** The scanner keeps the release pointer and the policy epoch FOR SHARE while it scans, up to 125 s now, 25 before. Whoever puts a design live or changes a right waits that long. Lock again after the scan instead, or say it in the record.
6. **PNG notes by a list of what goes.** Five kinds are taken out, all others stay. A list of what stays (the points and the colours) is safer, as the JPEG side does it.

## For the join
- `test/fixtures/section-blocks-s1/golden-renders.json` still holds the old `shrink`; `surface-data-binding.test.ts` will be red. Write it anew after looking at the difference.
- `test/helpers/unit-part-seconds.json` has no time for `file-check`, `file-taken-in` and `file-text`.
- `0447` changes seven functions in place: it must come after every migration that states one of them whole. `carry_record_files` as the record says.

## The list for the owner
Tables, the three functions the application may run and those nobody may run agree with `0447`. Missing in "changed in place": `apply_form_documents` (a refused file is still told as refused). Not said: Word, Excel, text and CSV can also be taken from customers by a link where a category for customers names them; Customize itself offers customers pictures alone. The rest is plain and complete.

## The controls
Nine were read; each breaks what it names and turns red for that reason. `file-room-counts-every-file` changes what the count adds, so it proves the sum and not "whichever way it came in"; the triggers make that true.
