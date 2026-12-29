# BATCH-290: lines, totals, copies, papers and lists (integrator lane, no new feature)

BLOCKS-ROUND.md holds for you whole; read BLOCKS-JOIN-NOTES.md (every line that names a piece below) and docs/execution/packets/BATCH-288.md as the pattern of the record. Branch packet/BATCH-290 from ddb98f5aaf3c0a4b69dba1b91280c7f554bc1c70 (packet/BATCH-288: batches 287 and 288 and the program without built-in orders). Critical: money, stock, one right. It may land before or after batch 289 (the outside pages), whichever is ready first.

## The pieces, all accepted, in this order, each its own merge commit
1. LINES-AT-ONCE-1 50067b7a0, then COPY-RECORD-1 4789962d65 (stands on it)
2. SETS-1 959ae6d992
3. TOTALS-RULE-1 b5c48e006b, then TOTALS-FREE-1 25c1ab09b9 (holds TOTALS-LINE-1 and TOTALS-ROOM-1)
4. PAPERS-GAPS-1 e26bbe785f, EXCEL-OUT-1 (newest head of its branch), then PROVE-1 0acb1b16d (tests only)
5. COUNT-ORDER-2 8e63ba1aa1, PARTNER-CODES-1 80ca2b6ce8
6. FORMULAS-1 dd47225639, NEW-BESIDE-1 336bf17437
7. LAST and alone in its merge commit: FIRST-STOCK-1 ef985929f0 (holds FINISH-COST-1). It brings the one right of this batch and the only migrations; the owner is being asked. So keep it the last piece, so that the batch can also go without it.

Run the PostgreSQL files of a group while you merge the next one, two or three at once if your machine carries it; do not wait for everything at the end.

## By meaning, not by lines
- The pieces were built while the built-in orders still stood or on older heads. A claim of theirs that rested on a built-in receipt, bill or order stands on a company's own records now, unchanged in what it says; what is only provable on the frozen design goes there with a reason, as BUILT-IN-OUT-1 did it.
- What two pieces state in full (functions, page parts, form controls): compare the final text with each piece's own; list them in the record.
- The points for the join of each piece in the notes, and the cure of BILL-FIRST-1 beside COUNT-ORDER-1 (its last lines).
- Page parts of two pieces on one page: open a form with lines on a made-up type that has all of them at once (typing many lines, copy, sets, totals, "+ New" beside a link, a formula's words) and one list with a file to download.
- By hand to the cent, in ONE company of its own types: a sale with a set and a copied line, a rule on a total that stops it, one count with a line taken out, opening stock with a cost before the first receipt; the books balance and the stock check is quiet.

## Numbers and gates
Migrations after 0407, one after the other; if batch 289 lands first, they move after its 0408 and 0409 with `node scripts/regen-shared.mjs --after-merge`. Readers, shards (`node scripts/pack-postgres-shards.mjs`), regen, schema pictures made again. Look for tests that press what a piece moved, BEFORE you say done (`git grep` for the old words and addresses in test/). Before the push: check-expected-red, new-document-names origin/main, regen --check, eslint, prettier, both type projects, test/architecture whole (also ci-checkout.test.ts and built-in-orders-exit.test.ts), every PostgreSQL file of the pieces and their neighbours. A test above 85 percent of its own time limit: first ask whether the program got slower; only then more time, with a line in the record.
Record docs/execution/packets/BATCH-290.md, `Status: BUILT` only at the end, one table for the owner: each piece in one plain sentence, every new function or right in one plain sentence, what is NOT approved yet named so.
When all pieces are in and green in the lane: push JOINED BATCH-290 (one read of the join follows), then its points, then BUILT BATCH-290. Open no pull request.
