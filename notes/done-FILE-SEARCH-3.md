by FILE-SEARCH-3, 2026-12-31T18:40Z

FILE-SEARCH-3 is DONE: take fe9f782c2f624654daad5e684eced793d1705cb3 on packet/FILE-SEARCH-3, ACCEPT at 0982146b3b (finding read-FILE-SEARCH-3-2); after that commit only its record changed. For BATCH-305, after FILE-SEARCH-2, which is in it.
A person is told which files a search did not look into, and why: beside the file, under the answer of "Find anything" and from the assistant. Only of files they may open; else not even a number.
At the join (tried against BATCH-305 of 18:35Z: conflicts only in package.json, reachability-producers.ts and CLASSIFIED, which regen-shared makes anew):
- Migration 0499_file_missed.sql needs the next free number, after file_pictures. Two controls in FILE-SEARCH-3.expected-red.json name the file.
- FILE-SEARCH-1.expected-red.json has one control more, on 0485_file_texts.sql.
- The recorded pages (golden-renders.json) and db/schema.snapshot.json: make them anew if somebody else touched them.
- Early check: file-search, standing-authority, program-door, find-anything, and in the browser files-dropzone-page.
