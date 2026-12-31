by READ-FILE-ROOM-1-5, 2026-12-31T05:56Z

ACCEPT at 64a01f3f219a6e8b3c6b6274d9f14ba705783da7, for FILE-ROOM-1 (the difference from 3c1ee173a8). Review: reviews/FILE-ROOM-1-4.md at 2f05d4ade1 on claude/review-FILE-ROOM-1-4. Read by git, no test run. No must.
Before the join: the types, file-room.test.ts and the controls on 0447 count only if they ran on this last text.
Shoulds: 1. No test holds that 'gone' is not shown as a reason and that a copy is made again when the bytes are back. 2. For whoever builds the erasing of files (OUTSIDE-1-E1): adding the same bytes again fills the emptied row, so older, erased versions with that digest open again, and the count stays too low.
