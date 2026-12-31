Verdict: REVISE
e97877a200b6045bc29cab0b635bbee78e17f4e5

Read: the design FILE-ROOM-1 (one document, no code yet), by git only, against its order, ADR-0078, the code it will change at the same commit, and OUTSIDE-1-E1 at c105bfea2b. Nothing was run; the measurements are taken as written.

**In short:** the direction is right. Files stay in PostgreSQL, the key of the bytes does not change, one count takes the place of a sum over all files, and the picture maker that is there is widened. RULE ZERO holds: the files field and the files of a record, for every type, no type named, proof on a made-up type. Five things would do harm or break the order if built as written. Each cure is small.

## Musts
1. **A customer's upload link keeps the old room and is blocked by one waiting manual.** `contact_upload_stage` (0128, line 209; never written again since) refuses when everything that waits in the company, plus the new file, is over 41943040-20971520 = 20 MiB. It is not among the functions the agreement `file-store` says will be written again (`contact_upload_publish` is). With staff files of 100 MiB, one manual that waits, or that the virus check refused (its bytes stay up to 24 hours), makes every customer link of that company answer "unavailable", and nobody is told why.
   Cure: write it whole again with the new numbers and a share that staff files cannot take; free the bytes of a refused file at once. Test: a 100 MiB staff file waits, a customer still sends a photo.
2. **A big manual can be added and then not be opened, or not be added at all.** The design gives time by size only to an upload. A download has the same 30 seconds (`DOCUMENT_RESPONSE_MILLISECONDS`; `document-http.ts` destroys the answer when they are over): 96 MB needs a line of about 27 Mbit/s. Three more clocks stand in the way of an upload: `server.requestTimeout = 15000` in `staff-main.ts:827`, which covers the whole body; 25 seconds in `staged-scanner-worker.ts`, for its database statements and for the scan; 30 seconds in `staged-scanner-client.ts`.
   Cure: name every clock on the way in, through the scan and out, and give each time by size with an upper end. Test: a file of 100 MiB over a slow line, in and out.
3. **The place of a photo stays in it when the photo is small.** Part B says a photo is stored "without place and device", and choice 3 tells the owner so. The same part keeps "what is small enough" byte for byte. A photo of 1,600 points with the place in it is then stored, and handed on, with the place.
   Cure: byte for byte only when the file carries no such notes and is not turned; else take the notes out or write it anew. Test: a small JPEG and a small PNG, each with a place and a turn.
4. **What is made of a file does not go when the file goes.** The design and the agreement rest on `ON DELETE CASCADE` from `document_blobs`. That row will not be deleted: `document_versions` points at it without a cascade and cannot be changed or deleted (0048), ADR-0078 keeps version and digest after erasing, and the list of E1 names the column `bytes` as what goes, not the row. So the small picture, and the whole text of FILE-SEARCH-1, would outlive an erased file. The count of the room would not go down either, for it is counted on new versions alone.
   Cure: one general place that runs when the bytes of a row go, by emptying or by deleting: it takes away the small picture and the text and lowers the count. Say it in the agreement now, FILE-SEARCH-1 builds on it. When E1 is joined, the new tables need their answers in its list.
5. **One company can stop all others on the same server.** 100 GiB for every company without a row, and nothing looks at the sum. Today's 100 MiB made that harmless. When the disk is full PostgreSQL writes for nobody: no sale, no payment, in any company. "It is a limit, not disk that is paid at once" is true, and is just why it can be promised many times over.
   Cure: a second limit for the whole server, set by the installer to fit the disk, asked at the same moment as the company's; `staff file-room` shows what is promised, what is kept and that limit, and warns before it is full. Without that number set, the room of a company stays small.

## Shoulds
1. **The proof at size (D) does not say how many bytes.** The order wants backup and restore proven at a year of a rental shop, which the design puts at 50 GB. Database, dump and restored copy together need about three times that; my own sandbox showed 60 GB free. Say what is run with real sizes, where, and what is only reckoned. 75,000 tiny files would prove the count, not the backup.
2. **Memory.** 48 million points take 1.9 GB. Two staff uploads and two from customers may run at once. Say the most points taken (today 16 million in `document-content.ts` and in the worker), one picture at a time with a line to wait in, and the words for a picture that is too large.
3. **Two people with slow lines block all uploads.** The places for writing are two for each process, for all companies. With time by size they are held for minutes. Give large files a place of their own and a company no more than one of them.
4. **A category's own limits.** `maxBytes` is asked before the server makes a photo smaller, so a category of 2 MB refuses a phone photo that would fit afterwards; a category that takes only PNG refuses the JPEG we made of it. Say which size and which kind are asked, and when.
5. **Drawings and screenshots.** 170 points an inch holds for a sheet of A4. A large plan sent as a picture becomes unreadable, and the original is gone. Let a field say "keep as it comes", for every type alike, or keep PNG as it is up to the limit. Put it to the owner beside choice 2.
6. **The count.** Take the `unversioned_reserve` bytes along, as the three functions do today. One test compares the count with the sum of the stored files after uploads, papers, customer files and a restore; also when one company is put back alone with the triggers on, which could count twice.
7. **Who learns how full it is.** A whole percent, from 80 on, and only to who may add files. A customer behind a link reads only that it cannot be taken now.
8. **New kinds are only downloaded,** never shown in the page (`mode=preview` answers `inline` for any kind today).
9. **HEIC** is read only where the browser can. Say what others read, with the cure. Old files have no small picture: say who makes it.
10. **ADR-0078** states 20, 40 and 100 MiB, the three kinds and the 30 seconds. Amend it in the same commit.

## For the read of the code
The new check of PDFs (FILE-TYPES-1) lets in things refused today. Its list of what is let in, and a red test for each danger, also in packed streams and older saved versions, belong to that read.

## For the owner, in plain sentences
- Photos are kept smaller than they were taken; the original is not kept.
- The place and the device are taken out of photos (true once must 3 is cured).
- Each company may keep 100 GB from the start, within what the server can hold (must 5).
- Nothing is bought, and no file leaves our server.
