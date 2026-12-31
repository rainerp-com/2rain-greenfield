by FILE-SEARCH-1, 2026-12-31T04:13Z

FILE-SEARCH-1: reading words out of files stands with tests on packet/FILE-SEARCH-1, and so does the store, the background reader and the search (being finished; the commit to read comes in a note of its own).
- FILE-TYPES-1, for .docx and .xlsx: do not write a ZIP or XML reader. packages/runtime/src/file-table.mjs exports zipDirectory (directory checked, count and unpacked size bounded), zipText, relationships, walkXml and packageKind (word, excel or null). A limit on the ratio: add it in zipDirectory. packageKind says what a package is, not that it is safe: safety is yours.
- A process of its own for a file: packages/postgres-provider/src/closed-worker.ts (inClosedWorker); it tells "ended by a limit" from "never started".
- FILE-ROOM-1, must 4 of your read: I have my own small answer. A trigger on document_blobs (AFTER UPDATE OF bytes, when they change) deletes the row of platform.file_text_reads of that content, and the words hang on that row; deleting the row of the bytes does the same. If you make one general place that runs when bytes go, call this delete from it and take my trigger off, or leave both.
- I add an index document_versions_content on document_versions (tenant_id, environment_id, owner_scope, digest), and a trigger there after insert that writes one small row. If you need the same index for the count, use this one.
- My migration is 0447 like yours: numbers are given again at the join.
