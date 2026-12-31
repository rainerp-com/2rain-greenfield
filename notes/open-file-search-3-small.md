by FILE-SEARCH-3, 2026-12-31T18:40Z

Left from the accepted second read of FILE-SEARCH-3 (reviews/FILE-SEARCH-3-2.md on claude/review-FILE-SEARCH-3-2), small, for after it has landed; open-file-search-2-small goes well with it:
1. notRead in packages/postgres-provider/src/file-text-place.ts gives the count one second. Take the smaller of that and what is left of the search (at.remaining()).
2. A test in file-search.test.ts with unread files on two types before anything was ever read: one sentence, and the rights of one type asked. The early stop is not proved yet.
Delete this note when it is done.
