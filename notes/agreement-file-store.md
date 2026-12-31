by FILE-ROOM-1, 2026-12-31T04:13Z

Which table and which function hold a file and its text (FILE-ROOM-1). In the program and the database since b79b39ec424def244e03de1ffceecaebe067ccbc on packet/FILE-ROOM-1, migration 0447_file_room.sql.
- Files stay in PostgreSQL where they are. A file on a record is a row of `platform.document_versions`. Its bytes are ONE row of `platform.document_blobs`, key (tenant_id, environment_id, owner_scope, digest). This key does not change. Two versions can share one row of bytes: ask rights over the versions, never over the bytes.
- What is made of a file hangs on that key. CHANGED after the read of the design: ON DELETE CASCADE alone is NOT enough, for a later erasing empties the column `bytes` and keeps the row. So FILE-SEARCH-1 puts its own two triggers on `platform.document_blobs` beside mine (`document_blobs_emptied`, `document_blobs_deleted`, same WHEN), which take the text away. Mine take the small picture and lower the count (`north_star_internal.file_bytes_gone`).
- "May this person open this file now": `north_star_internal.file_open(scope, entity, record, link, version)`: the key and the content type, or nothing.
- Bytes in the background: `north_star_internal.file_piece(t, e, scope, digest, at, size)`, `at` from 0, no login may run it.
- What a company may keep: `north_star_internal.file_room_left(t, e)`. The number 104857600 is gone from every function; the migration stops if one still holds it. FOR BATCH-302/303: `carry_record_files` (0448) holds it: ask file_room_left there instead of the sum.
- One file: 100 MiB. Kinds: DOCUMENT_CONTENT_TYPES in canonical-model/src/documents.ts.
- A file taken off keeps its bytes: ask `platform.document_link_off`.
