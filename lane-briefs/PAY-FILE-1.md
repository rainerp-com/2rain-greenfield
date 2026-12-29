# PAY-FILE-1: what is missing between paid bills and the bank

**A company adds this by** adding "a file for another program" to a view of any list with amounts, **sees then** the file and its warnings, **and without it** there is no such button.

BLOCKS-ROUND.md holds for you whole (its base does not); in BOOKS-PLAN.md "Rules for every piece" and the paragraph of your piece hold. READ FIRST what was found: `git show origin/packet/BOOKS-CHECK-0:docs/execution/packets/BOOKS-CHECK-0.md`, the part of your piece and "Every place where a payment is put on its paper today". Do not search again for what stands there; say where it is wrong. Branch packet/PAY-FILE-1 from 8533dff33061cb69aa05f08d4bb337fedd2c6684 (packet/BATCH-288). Migration number for now: 0424. The page side hangs on BOOKS-PARTS-1 (packet/BOOKS-PARTS-1, being designed): offer your buttons, lists and tasks through the shared catalogues, never in bookkeeping/workspace.ts. Test of every piece: a company without it has the same screens as before; one that has it takes it off again and its history stays.

Most is there and proven (one press pays many bills; a file in the company's own columns). **Build only the three that are missing, each general:**
1. **A layout beyond CSV** for the file of a view: fixed widths, filling, a first and a last line with count and sum, a running number, how days and amounts are written. A company sets it up itself; no name of a bank in code, the two layouts in the test are made up. Any list of amounts can be its source.
2. **A fact "this field was changed in the last ... days"** for any field of any record type, from the change documents, in `record-fact.ts`: usable in rules, warnings, conditions and the review of a payment. For a bank number that changed, the person who pays is told who changed it and when, also where they may not read the number itself.
3. **An amount in words** as one more calculated text for papers, so that a cheque can be printed from a company's own paper. English first; say how another language comes.

The fact of point 2 is used again by BILL-IN-1 (bills that arrive by mail): build it once, for all.

**Settle:** may a payment that was in a file stand in a second one, how is a file taken back, what is stored. The program moves no money and sends nothing.

**Done when.** 12 bills, one file, one yes; a second file for the same bill is refused, with a way to take the first back in the open; a bank number changed in the last days is named; count and sum of the last line equal the payments to the cent. A small piece: small runs.

First the design, at most 120 lines, first line of the commit DESIGN READY PAY-FILE-1; one read answers by a note, go on with what does not depend on it. End with CODE FINAL PAY-FILE-1. New kinds stay closed in the real sign-in; new functions, rights and logins are listed on top, none taken as given. Open no pull request.
