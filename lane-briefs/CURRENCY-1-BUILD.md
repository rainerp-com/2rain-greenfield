# CURRENCY-1, the build: other currencies in the books

You take over packet/CURRENCY-1, where the design stands (docs/execution/packets/CURRENCY-1.md). BLOCKS-ROUND.md holds for you whole; in BOOKS-PLAN.md "Rules for every piece"; lane-briefs/CURRENCY-1.md says what the owner decided. Critical: every posting. Migration number for now: 0426.

**First, one hour at most: the design cured.** The read (claude/review-CURRENCY-1-design; whole) says REVISE with six musts; the shape holds and every figure is right. Put in all six cures, the shoulds, and what the note on your branch says of THE ONE PLACE. The four questions: yes to all, the first only together with the set-up. No second read; the code read checks each must. Rulings:
- M1: at the month's end only what a paper settles later (receivable, payable, their credits) is turned back; a loan or a bank account is worked out and stays; a clearing account is never worked out. A test of a loan over three months.
- M2: one press writes its entries as one planned class; the books row is taken first, then the balances are read. Two at once count once.
- M3: every reader of the review's list, each with a test that two currencies are never added. A company with several currencies and no home currency is asked for one before anything is added up.
- M4: set-up, home amounts, rates and gain or loss land TOGETHER in one batch: never a rate without its gain and loss, and never a refusal without the way to set it up.
- M5: the undo of a use is of the day of the press; the settlement row has the column undo_entry, set once (settled with BANK-MATCH-1; not a second row).
- M6: the owner's list complete, by name, on top of the record.
Push it with the line: DESIGN CURED CURRENCY-1.

**Then build,** in slices that are pushed one by one and land together:
1. home currency and its set-up; home amount and rate on lines and balances; the migration for the entries that exist (all in the home currency, no posted entry touched, every fingerprint and figure the same: prove it on a filled database, before and after); rates typed by a person, corrected by a new revision, refused when missing or old. CODE DONE CURRENCY-1 SLICE 1
2. papers and bank accounts in another currency, gain or loss when paid (THE ONE PLACE is built by BANK-MATCH-1's slice 1: merge packet/BANK-MATCH-1 when it says CODE FINAL BANK-MATCH-1 SLICE 1 and its note says accepted; until then the arithmetic and its unit tests). CODE DONE CURRENCY-1 SLICE 2
3. the month's end; all readers. CODE FINAL CURRENCY-1

A company with one currency sees nothing of it, and all its tests stay as they are. Tax on papers in another currency stays refused everywhere. Do not touch what closes books or parts of them (LOCK-PARTS-1 comes after you). New kinds closed in the real sign-in; new functions, roles and rights listed, none taken as given. Open no pull request.
