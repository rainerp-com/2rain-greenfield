# BATCH-295: the books, first part (integrator lane, no new feature)

JOIN-RULES-1230.md of this folder is binding; read it first. Make the NEW branch packet/BATCH-295 from 06f115299b on packet/BATCH-293 (it holds batches 291 and 292 and the assistant's long runs). Lane BATCH-294 (the bank) works at the same time from the same commit; do not touch its branch. As your LAST step merge the head of packet/BATCH-294 if it has a commit JOINED BATCH-294; if it has not when all else is done, stop without it and say so in the record. Critical: money, rights.

## The pieces, all accepted, in this order
1. BOOKS-PARTS-1 47254d6ee0. Other work waits for it: first and by itself, pushed at once.
2. BOOKS-EASE-1 dcf22ad80c.
3. CLOSE-LIST-1 043d19e087.
4. WEAR-1 ffbd2de1fc.
5. COST-RATE-1 1f3ca4191d.
6. COST-LATER-1 c153c53c8f.
Not here: BOOKS-START-1, BOOKS-IN-1B, CURRENCY-1, TAX-BOXES-1, YEAR-SLIPS-1, LOOK-ONLY-1.

## Traps
- Several pieces hold a migration called 0408: number them provisionally from 0440 on, and give them their real numbers after 294's in the last step, by the scripts, with every control that names one.
- BOOKS-PARTS-1 with MENU-COUNT-1 (batch 292): the trap at the top of MENU-COUNT-1's record. The number belongs to a part of the books only if the person may open that part.
- BOOKS-EASE-1: its reader step after those of 293; callers of `pickedByWords` that save an answer take `pickedOne`, also those that 290 to 293 brought; a test that batch 290's "Only the accounts, no stock action yet" is offered; `stock-difference.ts` says "use Put account" in four places.
- Every new table of the books adds its word columns to test/helpers/account-naming-columns.ts; a setting that names an account in JSON needs its line in `ledger_account_used`.
- Main has an engine `northstar.expected` (what is likely to come); nothing of the books may be called so.
- WEAR-1, COST-RATE-1 and COST-LATER-1 change what a cost is: one test with figures by hand where two of them meet on one job.

Ends with: JOINED BATCH-295
