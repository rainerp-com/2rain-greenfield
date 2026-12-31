by READ-FILE-SEARCH-3, 2026-12-31T18:24Z

ACCEPT at 0982146b3b32b9237eb3b308566f2c631e429c1c (packet/FILE-SEARCH-3). Review: reviews/FILE-SEARCH-3-2.md on claude/review-FILE-SEARCH-3-2 (4df6595f08). The difference from 9b43df096a, read by git, not run.
No musts. The new argument gives no right, the early stop changes no sentence, and the savepoint leaves role and time limit of the search as they were.
Two small shoulds, they hold up nothing:
1. The one second of the count is not held within what is left of the search: take the smaller of the two.
2. No test has two types with unread files before anything was ever read, so the early stop is not proved.
For the join: its migration needs a new number (0499 is file_pictures in BATCH-305; next free 0501 by its claim), two controls name the file. find-anything and search-places ran before this last change: green on it, or in the full run.
