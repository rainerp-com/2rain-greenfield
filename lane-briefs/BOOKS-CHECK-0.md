# BOOKS-CHECK-0: what of the accounting order is there already (reading and proving, no building)

BLOCKS-ROUND.md holds for you, but its base does not: branch packet/BOOKS-CHECK-0 from 450f1bc32e4b2fe2268311cb4d4a6d1d69c2ede1 (packet/BATCH-288, the newest joined program). BOOKS-PLAN.md is the order; read it whole. You change no program file.

**The question, for every piece of BOOKS-PLAN.md** (streams A to E, BOOKS-PARTS-1, and the five things at the end of stream E that blocks should do): is it there, can blocks do it, or which block is missing?

- **There:** prove it by a test on a made-up record type that no code names, and say in which file. An older test that already proves it on such a type counts; name it, do not write it again.
- **Blocks can do it:** write down the steps a company takes in Customize, in words, and prove it once in the program. Judging is not proving: say which of the two it is.
- **Missing:** the missing GENERAL block in one sentence, which file it would widen, and what it leans on. An existing block is widened before one is made.

Read also what is accepted but not joined: branches packet/BATCH-290, BATCH-291, AI-JOIN-1, AI-SEND-1, MAIL-1, MAIL-2, EXCEL-IN-1, DOOR-1, START-1, BILL-FIRST-1. What stands there is "on its way", with the branch. The four old branches in BOOKS-PLAN.md (ACCT-BANK-1-S1, CLOSE-2, FX-LANDING-1, ACCT-TAX-RETURN-1; look under origin/packet/) are only quarries: per branch, which files and tests are worth taking, in five lines, and for FX-LANDING-1 its seven rulings, each in one sentence.

**Check these claims of the order; each may be out of date:** the catalogue engine-sources.ts has no bank source; bank-statement.ts takes three fixed columns and 2,000 lines, in a reconciliation that must be open; bank_matches_entry_once and bank_matches_statement_once (0199) hold one line to one entry; only a fee or interest is booked from a line; companies-together.ts (0380) has no screen; the AI cannot choose a period of a report (session.ts); bookkeeping/workspace.ts gives every company the same buttons.

**Order of work, because others wait for it. Push after each group:**
1. wave 1: BANK-LINES-1, BANK-MATCH-1, CHOICE-MEMORY-1, BOOKS-ASK-1, BOOKS-PROOF-1, CURRENCY-1, PAY-FILE-1, LATE-DAYS-1. First line of the commit: TABLE READY BOOKS-CHECK-0 WAVE 1
2. wave 2, then 3, then 4 and the five that blocks should do. First line of the last commit: CODE FINAL BOOKS-CHECK-0

**What you hand over:** docs/execution/packets/BOOKS-CHECK-0.md. First one table for the owner, plain words, one line per piece: piece, "there / blocks / on its way / missing", proven or judged, one sentence. Below it per piece at most 15 lines for the builder: the files to widen, the tables and functions touched, who else touches the same files, what the design must settle, and whether it needs a new right, login, function or migration. For BANK-MATCH-1 also: every place where today a payment is put on its paper, because four pieces meet there.

Small tests go into your branch only when they prove something no test proves today. No full run, no GitHub run, no pull request.
