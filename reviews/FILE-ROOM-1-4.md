Verdict: ACCEPT
64a01f3f219a6e8b3c6b6274d9f14ba705783da7

Read: the difference from 3c1ee173a8, by git only. No test was run. Two lists were counted from the files as they stand in the commit; it says so where that is.

**In short:** the small copy still goes with its file, nobody sees more than before, and no rule was loosened. No must. RULE ZERO is not touched. No new table, function, login or right.

## Migration 0447
- **Emptied, not deleted.** `file_bytes_gone` takes the copy out and writes 'gone'. What stays is the key: the digest, which stays in `document_blobs` too. If the row of the bytes itself is deleted, the row of the copy still goes by ON DELETE CASCADE. `AUTH006_HARD_DELETE` was not changed.
- **'gone' reaches nobody.** `file_small_picture` treats such a row as no row, so a person gets the same answer as when no copy was made. Who may ask is unchanged: `file_open` still asks `read_document_version`.
- **Made again only after 'gone'.** `file_small_picture_keep` overwrites a row only where `why = 'gone'`. A copy that stands (its `why` is empty) and a picture that cannot be made small stay as they are. The same bytes do come back in practice: every way in writes them again over the emptied row (`ON CONFLICT ... DO UPDATE SET bytes`).
- **Two at the same moment.** `keep` still holds the row of the bytes and asks that they are there. If they are being emptied it waits, then finds none and writes nothing. Two first looks: the second changes nothing.
- The schema snapshot holds the same four changes and no other.

## The lists of tests
- **`merge-points-at`**: every table in the snapshot has an answer (counted), and the three new ones have one each. The answers are true: the count and the copy hang on the bytes, which a merge leaves alone.
- **`staff-kind-fields.json`**: only `addUploadCategory` gained, and only the four kinds of files. That fits: none of them posts, gives a right or reaches the network. This list opens nothing, and a category for customers stays closed to a signed-in owner as before.
- **The two pinned controls**: both texts stand once in 0447, inside its DO block, so the gate cannot place them, and 0447 is the last migration here. 3015 controls on migrations less 58 pinned is 2957, the number in the file (counted).
- **`file-room-small-copy-goes-with-the-bytes`** still fits: its text stands once, and with it changed the copy stays and the test ends at "the small copy outlived its file". The test now counts copies instead of rows, which is what matters.
- The case of the whole server now gives itself its room and rights, so it no longer leans on the case before.

## Shoulds
1. **No test holds the new half.** Nothing shows that 'gone' is not given out as a reason, or that a copy is made again when the bytes are back. If `AND p.why IS DISTINCT FROM 'gone'` were lost, the list would never show that picture again and no test would turn red. A few lines after the emptying in the case that is there: put the bytes back, look, expect a copy.
2. **For whoever builds the erasing of files (older than this difference; nothing empties bytes today).** When the same bytes are added again, the emptied row is filled, so every older version with that digest in the same scope opens again, also the one that was erased. The count takes off all versions when the bytes go, and adds only the new one when they return, so it is too low from then on. That piece has to decide both.

## Before the join
The record still says that the types are owed on the last text and that nine own controls and two of X14 are being run. This commit changed 0447 again, so the controls on it and `file-room.test.ts` count only if they ran on this text.

## The list for the owner
Unchanged and still complete: three tables, three functions for the application's login, seven that nobody may run, seven changed in place.
