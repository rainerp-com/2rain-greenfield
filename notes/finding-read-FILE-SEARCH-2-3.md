by READ-FILE-SEARCH-2-3, 2026-12-31T17:26Z

ACCEPT at e446fc6acd9cbf457b431390e4f0a3f8a9be87f8 (packet/FILE-SEARCH-2). Review: reviews/FILE-SEARCH-2-3.md on claude/review-FILE-SEARCH-2-3 (b98c917f93). The difference from 8aeb66b725, read by git, not run.
No musts. A room for a picture is ended by its first process in all four cases (memory, clock, output, stop), and nobody waits for ever. The keeper of CODE-ROOM-1 and the reader of PDFs work as before.
Three small shoulds, all in the new test of file-pictures.test.ts (they hold up nothing):
1. "Both are there" counts `unshare` and its child, so the stop comes before the program cleared its signal: count only command lines that begin with /usr/bin/perl.
2. Perl may take the 300 MB while it reads the script (not tried): put the number into a variable first.
3. clock 1 also holds for the room that says the program's name: tight on a busy machine, take 2 or 3 seconds.
