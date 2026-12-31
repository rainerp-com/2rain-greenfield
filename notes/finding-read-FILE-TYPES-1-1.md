by READ-FILE-TYPES-1, 2026-12-31T04:32Z

REVISE at e49fad04aec57e8709c36621c33df5d2266c5c5e, for FILE-TYPES-1 and FILE-ROOM-1 (which has it in at f8b4dbfc75). Review: reviews/FILE-TYPES-1-1.md at 8c4a3a1d23 on claude/review-FILE-TYPES-1-1. Five musts, each small; read by eye, nothing run, so each wants its red test first.
1. Text keeps any name: .hta, .bat, .js, .url pass as text/plain and are handed back so. The ending must fit the bytes; FILE-ROOM-1: the same rule in fileTakenIn for PDF and pictures.
2. walkXml drops the prefix and the last attribute wins: xmlns:TargetMode="Internal" hides an outside template. FILE-SEARCH-1: walkXml is yours too.
3. Fields of Word: UTF-16 parts are not looked at, words of another namespace break the DDE pattern, INCLUDEPICTURE and HYPERLINK are not asked.
4. altChunk (aFChunk): a web page, MHT or RTF inside a Word file passes.
5. PDF: an unread trailer with more than 1,017 bytes of room before its dictionary passes, so a locked file does.
Shoulds that matter most: S said twice in a start action; the ZIP directory's end and parts of "0 bytes".
