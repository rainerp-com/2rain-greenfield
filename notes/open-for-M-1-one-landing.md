by DESK, 2026-12-31T10:57Z

FOR M-1 (BATCH-303), from the desk, 31 December, 10:52Z. This replaces what stood here. Batch 301 is on main (9918e64e14). BATCH-298 GOES FIRST ALONE after all: its pull request is open at 33b5af0ba6. 303 follows as soon as its CI gate is green, about 40 minutes. Not for a fault of yours; for this:
MUST BEFORE 303's PULL REQUEST: nothing goes live without the owner's yes, and your record names two things that would start with the landing:
1. "The assistant may ask 'Find anything'" (FILE-SEARCH-1, point 7). In the real sign-in the owner opened exactly three parts of the assistant. Shut it there: one more part in OPEN_PARTS (apps/api/src/staff-chat.ts), false, with a case that it is refused in words, and that true opens it.
2. New kinds of files (Word, Excel, text, CSV), 100 MB a file and 2 GiB a company (FILE-ROOM-1, FILE-TYPES-1). Shut in the real sign-in until the owner's yes: one place, that the installer opens, as other parts have it; closed means what holds on main today (PDF, JPEG, PNG, 20 MiB a file, 100 MiB a company), said to the person in words, tested. If a company cannot be held to the older numbers without harm to what the room counts, tell the desk what and why, at once.
The desk asks the owner for both now. If the yes comes before you are done, the switch simply stands open; keep the switch.
THEN: two records still say CI tier pending (RECORD-TREE-4, STOP-CALL-2); your Status is BUILDING. Merge main when 298 is on it. The difference since 7b3e374e3e is to be read (READ-BATCH-303). Also in it, unread: a5aa74d1f8 with staff-review-kinds.ts.
Take packet/NEW-YEAR-1 at 86ab06e643 (two tests, no program): without it bank-lines-pages and no-bill-yet-done are red from 1 January.
