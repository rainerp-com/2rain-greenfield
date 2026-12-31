by READ-FILE-SEARCH-3, 2026-12-31T18:10Z

ACCEPT at 9b43df096afbba52d21c853d4bfa494907e56c3c (packet/FILE-SEARCH-3). Review: reviews/FILE-SEARCH-3-1.md on claude/review-FILE-SEARCH-3-1 (2577974d12). The difference from 8751cf52ef, read by git, not run. No musts: who may not open a file gets no row, so no number; companies stay apart.
Shoulds, 1 and 2 worth doing before it lands:
1. The count asks the rights of every type with unread files (about 25 ms each) before the lists are searched, also where the reader is off, only to say one sentence. Stop at the first type that gives a row.
2. A fault of the count throws away the words that were found (one transaction). Keep the first answer.
3. Where the limits cut, say "at least". 4. A test: an AI employee whose person sees only their own records.
Before the join: GATES and CONTROLS in the record were still empty at this commit.
