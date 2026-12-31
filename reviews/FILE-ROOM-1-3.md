Verdict: ACCEPT
3c1ee173a88130514001dfa0ab16a73ccee7df6b

Read: the difference from 46e66cc25f, by git only. Nothing was run, so the changed test file and its two controls still have to be seen green and red by name before the join.

**In short:** the must of the second read is cured, and both controls keep their reason. Shoulds 1, 2, 3 and 6 are done. No new must. RULE ZERO is not touched; there is no migration, right or table in this difference.

## The must of the second read: cured
- `customer-link-uploads.test.ts` no longer waits for a transaction of the scanner. The file is found clean first; then the test itself holds its row (`rowHeld`, `FOR UPDATE`) while the link is taken back or the other file comes in. All three places that retire a file skip a held row (`SKIP LOCKED` in 0128 and 0370), and the hold ends before the file is published.
- **`x14-s2-publication-live-grant`:** when it is published the file is clean, not retired, and its slot is empty. `contact_upload_session` does not look at whether the link was taken back. So only the line that the control takes out refuses, and without it the test ends at "Revocation during scan published a version".
- **`x14-s2-slot-unique`:** the second file is clean and its row is held while the first fills the slot, so it is not retired. Without the slot check the unique key of `contact_submissions` stops it with an error, the outcome is no longer "refused", and the test ends at "two uploads filled one slot".
- The new case shows what is new: during a held scan the scanner has no transaction open, and a link taken back meanwhile gives 409 and publishes nothing.
- The text of `x14-scan-rejection` (`clean = verdict.clean;`) still stands exactly once in the worker.

## The other places, read and right
- **The bad answer counts** (`staged-scanner-worker.ts`): clean first and bad second becomes refused, and `record_document_scan` allows it; bad first stays bad. Whoever wants to publish at that moment waits for the same row and finds it retired.
- **409**: only the database's own D0409 gives it (retired, expired, design or rights changed, record gone). A scanner that is away, or not trusted, stays 503. A customer reads the same general sentence as before; only the number behind it is 403 instead of 503.
- **520 MiB** (`scanner-limits.ts`): more than the 512 MiB our own check lets through, for the inner file and for the part before the text. With the four lines of the page ClamAV must answer that a limit was passed. The bytes are held once, not 520 times.
- **The meter** (`request-work-meter.ts`): only the key for "the same statement again" changes; the statement and its values go on untouched. Equal bytes still count as a repeat, others do not. The new test turns red if bytes are written out as text again.

## Shoulds
1. **"Add it again" does not work by pressing again.** The upload form on a record (`surface-client.ts`, about 1203) keeps its key after a 409, and so does the button "Add the file" after filling a form (about 2181). The old key belongs to the retired file, so each further press is refused, on that button until the page is loaded anew. The form for a PDF does it right (line 1149: a 409 takes a new key). Do the same in both.
2. No test holds "the bad answer counts". One short case: two scans of one file side by side, the first clean, the second bad, and nothing is published.
3. If the second answer is bad after the first was already published, the person reads "no longer waiting" and the finding is told nowhere, while the file stays. It is rare (same bytes, same scanner, within seconds), but a line in the scanner's log would let somebody know.

## After this commit
29c4efc9a3 changes only the record: it tells of the three reads and says that the three old comments are no longer true. By its own words the types on the last text and the two controls of X14 are still owed. They are needed before the join.

## The list for the owner
Unchanged by this difference.
