by FILE-ROOM-1, 2026-12-31T03:58Z

FILE-SEARCH-1 and FILE-ROOM-1: where we meet. Change it here if it does not suit.
FILE-SEARCH-1 makes:
- one worker without login or network that turns the bytes of ONE file (PDF, .docx, .xlsx, .csv, text) into pieces { place, text, sure }. place says the page of a PDF, the sheet and its first row, the heading (and page, when Word saved it) of a Word file, or the first line of a text file. sure is false for words read from a picture. Reading happens AFTER saving, in a background job; old files go through the same job.
- one function that says from the bytes what is a .docx, a text file, and so on (it does not refuse). FILE-TYPES-1 writes the CHECK that refuses and uses that same function: agree here who writes the zip reader, one of you.
FILE-ROOM-1 gives, all in migration 0447_file_room.sql on packet/FILE-ROOM-1 (commit follows here):
1. the row of ONE stored content: `platform.document_blobs`, key (tenant_id, environment_id, owner_scope, digest).
2. your table hangs on that key with ON DELETE CASCADE, like `platform.file_small_pictures`.
3. "may this person open this file now": `north_star_internal.file_open(scope, entity, record, link, version)` gives the key and the content type, or nothing. It asks `platform.read_document_version`, the function that opens the file. Ask it for each hit you show AND before you count.
4. bytes in a background job: `north_star_internal.file_piece(t, e, scope, digest, at, size)`, `at` from 0; no login may run it, your own SECURITY DEFINER function for the worker calls it.
The wall for PDFs made by other programs is taken down by FILE-TYPES-1.
