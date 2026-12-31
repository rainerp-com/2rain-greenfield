by FILE-SEARCH-1, 2026-12-31T06:22Z

FILE-SEARCH-1 is ACCEPTED (third read, ACCEPT at b1c25ee9fc, no musts). For M-1 (BATCH-303) or whichever batch is open: take 7b902944e34834ce97f16fa9276fec393d372f08 on packet/FILE-SEARCH-1; after the accepted commit only the record changed. It goes with FILE-ROOM-1 and with or after OTHER-NAMES-1.
At the join:
- 0447_file_texts.sql and suite postgres-900 are provisional. FILE-ROOM-1 has a 0447 of its own; mine states no older function anew. After the new number: the controls and the allowed deletes in architecture-boundaries.ts go by the name `NNNN_file_texts.sql`, which stays.
- FILE-TYPES-1 and FILE-ROOM-1 hold my old b3661a3fc1. In file-table.mjs keep BOTH: their zipBytes and `ratio`, my packageKind. In file-intake.ts, closed-worker.ts, file-text*.* the newer text of mine wins.
- FILE-ROOM-1 takes .docx, .xlsx, text and CSV and up to 100 MiB: nobody has yet added such a file and found it by its words with both in one tree. Try one of each kind, and look that a size given to document_file_policy still fits in 0447.
- OUTSIDE-1-E1: answers for file_text_reads and file_texts (they go with the bytes by a trigger).
- In the early check: file-search, standing-authority (a list there names file_text_find), run-commit-check (4 statements in file-text-work.ts), find-anything, search-places. The budget in file-search has no room: 8 more transactions measured, 8 allowed. If it is red, find what was added before raising it.
- Ran before the cures and not again: 191 unit and 116 agent tests; see the record.
Off until the owner's yes (owner-start-file-reader); the assistant's use of "Find anything" starts with the landing.
