# BATCH-288: the accounting batch (integrator lane, no new feature)

BLOCKS-ROUND.md holds for you whole; read BLOCKS-JOIN-NOTES.md (every line that names a piece below), and docs/execution/packets/BATCH-287.md as the pattern of the record. Branch packet/BATCH-288 from the newest head of packet/BUILT-IN-OUT-1. Critical: money, stock, rights, migrations. It lands after batch 287 and after BUILT-IN-OUT-1 (PR 382).

## The pieces, all accepted, in this order
1. TAX-IN-COST-1 fd2e6a3ea5
2. MADE-COST-1 f8624e8a5
3. LIST-SPEED-1 607ee39dba, then ENTRY-SPEED-1 2c71015dbe, which stands on it (accepted, no right, no migration). Two things with it: the record says that a request made in that moment in another company may be missing until the next load; and measure the entry once for a person who sees only their own records and has none, among 200,000 records of the company (if it grows with the size, name it as a limit with its figure, do not cure it here).
4. From packet/REPORT-TWO-1 only the two cures of a fault that is on main (a report over "Clocked time" was offered and then stopped): 3c41781a8 and 077239b74, with the one-line type cure in test/postgres/time-sources.test.ts of f11bef335. Not the packet.
5. THEN merge the head of packet/BUILT-IN-OUT-1 whose message begins "BUILT BUILT-IN-OUT-1" (it brings batch 287 and OWN-NAMES-1); if it is not there yet, go on testing 1 to 4 and look again every 10 minutes.
6. BILL-FIRST-1 977c38b4e last (it meets OWN-NAMES-1: `ownAmong` and `isTheirs` once; `takeReads`; `automation-read` on the list).

## By meaning, not by lines
- `stock_books_reconcile_movements` is stated by TAX-IN-COST-1 and by MADE-COST-1: one text that holds BOTH clauses, one test with both in one company, and the check measured on a company with some hundred such returns.
- Every function that two pieces state in full: compare the final text with each piece's own; list them in the record.
- The pieces were built while the built-in orders still stood. Each claim of theirs that rested on a built-in receipt, bill or invoice stands on a company's own records now, unchanged in what it says; what is only provable on the frozen design goes there with a reason, as BUILT-IN-OUT-1 did it.
- `own-equipment-step.ts` (MADE-COST-1) is not on the list of `link-set-later`: read the file, enter it with its reason.
- By hand to the cent, all in ONE company of its own types: a supplier's bill that comes before the goods, with a part of its tax that cannot be claimed; the goods made into something with hours of a worker; sold; a part sent back; the books balance, the stock check is quiet, and the cash report of batch 287 agrees.
## Numbers and gates
Migrations after 0404, one after the other in the order of landing; readers, shards (`node scripts/pack-postgres-shards.mjs`), regen, schema pictures made again. Before the push: check-expected-red, new-document-names origin/main, regen --check, eslint, prettier, both type projects, every PostgreSQL file of the pieces and their neighbours. Any single test above 85 percent of its own time limit gets more time and a line in the record.
Record docs/execution/packets/BATCH-288.md with `Status: BUILT` only at the end, one table for the owner: each piece in one plain sentence; every new function or right in one plain sentence (MADE-COST-1's seven and the unclaimed tax have the owner's yes; tell that `unit_place_rests` and `require_record_archivable` allow slightly more); anything else that is new is named as NOT approved yet.
When all pieces are in and green in the lane: push JOINED BATCH-288 (one join read follows), then its points, then BUILT BATCH-288. Open no pull request.
