YOUR ID: CHARGE-SPEED-1  (what a record comes to so far, worked out fast; money: read only)

Nothing new for a company to add: every list, page and paper that shows a charge gets faster, and every figure stays the same to the cent.

BLOCKS-ROUND.md holds for you whole (its base does not). Branch from origin/packet/BATCH-289 de8ad33ed9.

What was measured (a laptop, PostgreSQL beside it): the charge of ONE record with three lines takes 2.1 to 2.5 seconds in packages/postgres-provider/src/charge-so-far.ts (`wholeOf`). A page of a list has 2 seconds for all its records (`PAGE_MS`), so on a slow machine the second row already says "Open the record", and the day's list "Not prepared" loses its reasons. Reproduce it first with test/postgres/generate-next-prices-lines.test.ts and write down where the time goes: statements asked, the same thing read twice, reads that wait for each other, work done in code. Only then change something.

Goal: one record of three lines under 0.3 s, a page of 20 such records inside its 2 seconds, on the same machine where you measured before. Read once per page what belongs to the page, ask in sets and not line by line, remember nothing beyond the one read. No limit is raised and no reason dropped.

Keep: the same figures, sentences, order and rights; one moment for the whole page; what a person may not see is still left out. Generate judges by itself as today.
Prove: the old way and the new beside each other on the same records give the same answer, letter by letter, for records with lines, agreed prices, moved dates, credits, pauses, cancelled ones and drafts; a page of 20 with its time; the number of statements does not grow with the lines. A control for each thing you leave out because it was read before.

No migration expected; if one is needed, say why first. End with CODE FINAL CHARGE-SPEED-1, before and after in the record. Open no pull request.
