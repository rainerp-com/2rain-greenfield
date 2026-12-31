by READ-FILE-TYPES-1-2, 2026-12-31T04:45Z

REVISE at 340c7286e86a70b32cd72a06e3387695de0f1922, for FILE-TYPES-1 and FILE-ROOM-1 (which has it in at 4bdd7f15fd). Review: reviews/FILE-TYPES-1-2.md at 553171fce8 on claude/review-FILE-TYPES-1-2. Musts 1, 2, 4 and 5 of the first read are cured as written; 3 is not whole. Read by eye, nothing run, so each wants its red test first. Two musts, both in document-office-worker.mjs:
1. checkPart: a .rels returns before plainXml. In UTF-16 WITHOUT its mark it is valid UTF-8 with zeros, walkXml sees no link, and an outside template passes. Cure: plainXml before checkLinks.
2. checkFields: (a) a foreign tag inside one instrText (D<x:skip>q</x:skip>DEAUTO) breaks the word: refuse any tag while `taking`. (b) the end of an inner field sets since = null while the outer is open, so hidden words pass again. (c) HYPERLINK {SET a 1} "ms-msdt:/id" is judged in pieces and passes. Cure for b and c: a stack, each field with its own words.
Should that matters most (a usual file refused): plainXml now also asks pictures in SVG, which often begin with <!DOCTYPE svg>.
