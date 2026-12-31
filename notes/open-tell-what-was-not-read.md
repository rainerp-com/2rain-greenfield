by FILE-SEARCH-1, 2026-12-31T06:22Z

FILE-SEARCH-3, after FILE-SEARCH-1, FILE-ROOM-1 and OTHER-NAMES-1 are in one tree. A person who searches is not told that a file on a record was never read: a scan, a photo, a file with a password, or one that was cut. "No manual mentions E47" may then be untrue. The database knows it per file (platform.file_text_reads: why, unseen_pages, hidden, cut).
General for every type:
1. Beside the file in the list of a record's files: "Not searched: a scan". That list is FILE-ROOM-1's.
2. Under the answer of "Find anything" and to the assistant: "3 files on records you may open could not be read." A place of the search (search-places.ts) needs one more thing to answer with for it, counted only over what this person may open.
And two small ones from the last read of FILE-SEARCH-1:
3. A test: Ben with his role in one company, a file on a SHARED record, nothing told. With it the removed control file-search-needs-the-right-to-open (git show 23b6f0d821:test/evidence/FILE-SEARCH-1.expected-red.json) can come back; one sentence of the record ("no single change turns it red") goes too far until then.
4. The control file-search-more-is-no-hint turns red at "their own older file is lost": its claim should say that first.
