Verdict: REVISE
46e66cc25f353a04f5482cac63ec8826ad99e486

Read: the difference from 4bdd7f15fd, by git only. Nothing was run. What came from FILE-TYPES-1 was not read here (READ-FILE-TYPES-1-3 accepted it).

**In short:** the must of the first read is cured in code, and all six shoulds are done. One new must came with the cure of should 5: a required test now waits for something that never comes. The program itself stays safe: nothing wrong is published. RULE ZERO is not touched.

## The must of the first read: cured
- `scanner-limits.ts` asks ClamAV with a small ZIP that holds a file of 150 MiB with the harmless test text behind it. Every file waits for that answer (`await trusted()` stands before the first query, for staff and customers alike: both go through this one worker). "OK" means no file is taken, the log says why, and it is asked again with the next file.
- With ClamAV as it comes, with only `StreamMaxLength` raised, and with the first three lines of the page but not the fourth, the answer is "OK" and all is refused. That was the hole.
- The ZIP is built right as far as it can be read: offsets, sizes, checksums, the text whole and at the start of its own file.
- The page names the four lines and says what the fourth does. The record no longer says the opposite. What ClamAV really answers was not tried, and the record says so.

## Must
1. **`test/postgres/customer-link-uploads.test.ts` can no longer pass, and two controls lose their proof.** Its `scanWaiting` (line 1371) waits until the scanner's login is `idle in transaction`. The scanner now commits before it scans, so it is `idle`, and the three loops at 689, 768 and 791 never end; the held scan then breaks off after 30 seconds. The file was not changed in this difference.
   Another wait alone is not enough, for the test also builds on the row being held during the scan:
   - Taking the link back, or a second file for the same place, skipped a file under scan (`SKIP LOCKED` in 0128 and 0370). Now it retires it, so the scan ends in 503 and `assert.equal(await verdict, true)` is wrong.
   - The controls `x14-s2-publication-live-grant` and `x14-s2-slot-unique` need a file that is clean and NOT retired at that moment. Otherwise the retired file is what refuses, and the control stays green with its line taken out.

   Cure: let the scan finish clean first, then hold the row from the test itself while the link is taken back or the other file is published, as `document-form-staging.test.ts:930` does. So both controls keep their reason. Add one short case for what is new: during a held scan the scanner's login has no transaction open, and a link taken back meanwhile publishes nothing. Run this file and both controls by name before the join.

## Shoulds
1. **The question stops at 150 MiB, our own check at 512.** `document-office-worker.mjs:26` takes Word and Excel files that unpack to 512 MiB. Who sets `MaxFileSize` to 200M or more and leaves out `AlertExceedsMax` is trusted, and a larger part goes in unseen as "clean". It needs somebody who does not follow the page, so it is no must; but the page and the record say "no file is taken until the line is there", and that is not so then. Make `NOTHING` larger than what our check lets through, or say it.
2. **A "bad" answer can be thrown away.** Two tries of one file are now scanned side by side, and the first answer counts. If the first says clean and the second finds something, the finding is dropped (`staged-scanner-worker.ts`, `if (clean === null)`). Let the bad one win: `record_document_scan` already allows clean to become refused.
3. **The sentence is wrong for a file that was replaced or whose design changed during its scan.** The person reads "Document scanning is unavailable", though the scanner is well. "This file is no longer waiting. Add it again." would be true.
4. **Three comments are no longer true:** 0128 and 0136 speak of the row "a running scan holds". They are old migrations and stay; say in the record that only customers' statements and local use without the worker still hold it. The refusal "still being checked" of the "x" on a file is now hardly met.
5. No test holds the large place on the way out (`largeOut`), nor the new order of locks in `staff file-room`. Read, both are right.
6. The record says "eight texts" under "For the join"; `0447` changes seven, and its own list names seven.

## What else moved, read and right
- `document-http.ts`: a large file gives its ordinary place back and takes the large one; each way out, also the refusal and a line that breaks, gives back exactly the one it holds.
- `0447`: `file_small_picture_keep` holds the row of the bytes and keeps nothing once they are gone. No new function, right or table.
- `staff-file-room.ts`: the lock comes before both lines, with the same key as an upload.
- `small-picture-worker.mjs`: of a PNG only the named parts stay; a turned one is still drawn anew.
- `golden-renders.json`: the only difference is the photo script. The unit files have their times. The changed control of the count still turns red for its reason.

## The list for the owner
Agrees with `0447` and is complete; `apply_form_documents` and the kinds that customers can send are now in it.
