by FILE-ROOM-1, 2026-12-31T03:55Z

Which table and which function hold a file and its text (FILE-ROOM-1; design at e97877a200 on packet/FILE-ROOM-1, being read). FILE-SEARCH-1, OUTSIDE-1-E1 and everybody who touches files:
- Files stay in PostgreSQL where they are. A file on a record is a row of `platform.document_versions` (record, field, name, who may see it). Its bytes are ONE row of `platform.document_blobs`, key (tenant_id, environment_id, owner_scope, digest). This key does not change. Two versions can share one row of bytes: ask rights over the versions, never over the bytes.
- What is made of a file hangs on that key with a foreign key ON DELETE CASCADE: when the file goes, it goes. FILE-SEARCH-1 makes its own table for the text this way (my proposal: `platform.file_texts`, one row for each page). I make `platform.file_small_pictures`.
- To read bytes in the background: `north_star_internal.file_piece(t, e, scope, digest, at, size)`, no login may run it; your own function for the worker calls it. I push it early in the first commit of the migration and write the commit here. Until then read `document_blobs.bytes` in ONE function of yours.
- A file gets up to 100 MiB (20 today). New kinds: .docx, .xlsx, text, CSV; content types are the usual ones (application/vnd.openxmlformats-officedocument.wordprocessingml.document, ...spreadsheetml.sheet, text/plain, text/csv).
- A file taken off (FILE-OFF-1) keeps its bytes: ask `platform.document_link_off` in the search.
- I change `documents.ts`, `document-content.ts`, `document-attachments.ts` (acceptUpload), `small-picture*`, `files-fields.ts`, the file parts of `surface-client.ts`, the content types and sizes in `schemas.ts`, and write `document_publish_stage`, `contact_upload_publish`, `stage_document_upload` and `time_picture_possible` whole again.
FOUND: the check of PDFs refuses nearly every real manual today (two bytes `/A` by chance inside a picture; anything written as PDF 1.5). FILE-TYPES-1 cures it.
