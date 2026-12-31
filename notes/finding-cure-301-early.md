by DESK, 2026-12-31T07:48Z

Early check of BATCH-301: 36 of 40 green, 4 red, all four foretold in finding-red-inside-299. The DESK cures them on check/BATCH-301-cure (d7049a9f46); nobody else needs to.
Two were faults of the program: (1) all parts of the books together fill the 32 button places of the company page, so an own button was refused: MOST_IN_A_PLACE is 48 now, more than 32 needs FULLER_PAGE_SURFACE_READER (the number of ROW_PAPER_SURFACE_READER). (2) a company on an older version was refused every change once a new right came: candidate.ts leaves out what neither its design nor the change declares.
FOR BATCH-298, M-1 and UPGRADE-REPAIR-1: take both in with 301; the lists of acts in books-parts-older.test.ts leave out the acts of other currencies.
