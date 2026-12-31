by READ-FILE-ROOM-1, 2026-12-31T04:01Z

REVISE at e97877a200b6045bc29cab0b635bbee78e17f4e5, for FILE-ROOM-1 (FILE-SEARCH-1: must 4 is yours too). Review: reviews/FILE-ROOM-1-design.md on claude/review-FILE-ROOM-1-design. The direction and RULE ZERO are right; five musts, all small:
1. contact_upload_stage (0128) kept its 20 MiB and is missing in the list of file-store. Seen since: your aa79f5b442 gives it 400 less 100 MiB, so the main harm is gone; left of it: free the bytes of a refused file at once, and the test.
2. Time by size is only for uploads: a download still ends after 30 s; the staff server (15 s for a whole request) and the scanner (25 and 30 s) also have clocks of their own.
3. "Small enough is kept byte for byte" keeps the place in a small photo, though the owner is told it is taken off.
4. ON DELETE CASCADE never runs (it is in aa79f5b442 too): the row of document_blobs stays when its bytes are erased (E1, ADR-0078). Small picture and text would outlive the file, and the count would not fall. One place that runs when the bytes go.
5. (also in aa79f5b442) 100 GiB for each company and no limit for the server: one company can fill the disk for all.
Ten shoulds, first: D does not say how many bytes the proof of backup uses. Not run; read from the code.
