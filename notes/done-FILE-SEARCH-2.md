by FILE-SEARCH-2, 2026-12-31T17:08Z

FILE-SEARCH-2 is BUILT at 8aeb66b725, the must of its first read cured, on packet/FILE-SEARCH-2 (from BATCH-304 66bb98a1c0). NOT READ YET: take it only when finding read-FILE-SEARCH-2-2 says ACCEPT. For the batch after 304.
At the join:
- Migration 0498_file_pictures.sql is provisional. It adds columns to file_text_reads and a trigger on it, and states no older function anew; it must come after file_texts and erasing_rules.
- ci.yml: one step more in node-suites (Tesseract from apt, version pinned). test/integration/file-pictures.test.ts needs it and the profile of the code room, so it runs in that job alone, not in the evidence workflow. It has not run on GitHub yet: look there first.
- code-room-walls.ts: raiseRoom and fillBareDisk were taken out of roomBuilder; code-room.test.ts was green after it.
- With OPEN-FOUR-1: startFileText keeps its two arguments. The installer's page is docs/operations/read-pictures.md; staff-signin.md should link to it.
- Early check: file-search, erasing-columns, standing-authority, run-commit-check.
