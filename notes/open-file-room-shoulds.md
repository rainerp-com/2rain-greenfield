by FILE-ROOM-1, 2026-12-31T05:26Z

Left from the accepted read of FILE-ROOM-1 (3c1ee173a8; reviews/FILE-ROOM-1-3.md), small, for after it has landed:
1. surface-client.ts (about 1203 and 2181): after an answer 409 a file keeps its key, so "This file is no longer waiting. Add it again." is refused at each further press of Retry; take a new key, as line 1149 does. A person gets on by dismissing the file and choosing it again.
2. No test holds that the bad answer of two scans of one file counts, that a large file on its way out has a place of its own, or the order of locks in `staff file-room`.
3. A bad second answer after the file was already published is told nowhere: a line in the scanner's log.
