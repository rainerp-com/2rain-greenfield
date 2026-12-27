Verdict: ACCEPT
d212284b49304f1953bbae44b4b2c8f4b29cff0c
# INTERCO-STOCK-1

The one full code review of the engine, read against packet/BATCH-279 at 84d8e8e21. Read only: no test was run here, so whether the suite is green is CI's to say. This replaces the design read of 14c630375 (REVISE, five points). `0364` = db/migrations/0364_company_moves.sql, `cm` = packages/postgres-provider/src/company-moves.ts.

## Blocking

None. No hand-made screen, route or private wire is left: nothing under apps/web changed, no route was added, and the only change under apps/ is the title of the word in apps/api/src/staff-open-kinds.ts. `runtime.companyMoves` is offered by the serving gateways and only the tests call it.

## The five design points

1. Locks: met. The stock keys of both companies come first (cm:700), then the pointer, the policy epoch and both company records, lower ID first (0364:246). Both drafts follow, then the item rows, both period rows and both ledger companies (0364:266-285). Only then does the first movement take the environment-wide key. ADR-0094 point 9 holds. The test beside a sale in the second company and the control `ics-lock-late` stand on it.
2. One moment: met. Both documents and both entries carry the instant of `hold`. Two different business days are refused (0364:140).
3. Later cost: met. It stays with the sender and is said before the yes. An undo is refused while such a cost stands in either company (0364:159-165). A bill's price difference is stored in the same table (0348), so it is covered too.
4. Amounts: met. They are shown only to a person who may read costs in both companies: in the review, the stored move, the entry numbers and the reading of the document. The withheld digest covers IDs and no amounts.
5. One right: met. `stock_company_move_right` (0364:59) is asked at companies, review, hold, begin, finish, read and recent. Inside are only today's rights, and robots and the assistant are excluded.

Sales tax: asked for every new move in either company, a registration that starts later included (0364:118). It is not asked for an undo, which changes nothing about tax. That is as ruled.

## What could go silently wrong, traced

- Both or neither: one transaction. A deferred trigger refuses a half (0364:462-478), and the one-entry tripwire is opened only for the second half of a stored move (0364:322).
- Cents: the receiver takes the sender's cents line by line, and each half compares its total with the stored amount (0364:427). Lines of 0.00 and a move of 0.00 in all are handled. Batches, lots and serial numbers go through the posting kernel's own checks.
- Cost changed between review and yes: planned again under the locks, and another digest is refused (0364:287).
- A cost added, or a price-difference bill issued, before the move and taken back after it: refused by 0261/0299 and 0348 ("stock left since"), so the sender's average cannot shift under a move.
- Undo: an exact mirror, once only, and an undo cannot be undone. It is refused when goods of the item left the receiver since.
- Held, booked, short, wrong number, stock period closed, approval limit: the kernel's checks run in the rehearsal and again at the yes. Damaged goods: no test, see below.
- Two people, or one press sent twice: serialized on the stock keys. The second identical press gets the stored move (cm:710).
- Rights in one company only, and company C: the same single refusal, and no company is named before both rights are proved. A person of one company reads on their own document only that it belongs to a move between companies.
- The tests are real: preview and confirm through `runtime.companyMoves`, with the real kernel, ledger, combined trial balance and reconcile.

## Must change when contract(ENGINE-ACTIONS) lands (not blocking today)

1. One `STEP_CATALOG` entry with an engine half (may, read, run, where to go on). The record (lines 3, 5, 21) still names a separate `ENGINE_ACTIONS` table.
2. The order of the yes: "did this press already do it?" must come directly after the right. Today `confirm` (cm:1039-1050) reads the lines and resolves the grant first. Scene: 4 units moved, the answer is lost, the same yes is sent again. If the grant has expired, a raw error is thrown. If the word was closed meanwhile, the person reads that nothing was moved although 4 units were. Nothing is posted twice by that press, but the person may start a second move. Cure: after the right, look up the stored move by the ID made from the request key, and answer with it.
3. The entry must say what it locks. Today only SQL comments do.
4. It must be marked as a person's own yes only: never a step, a rule or an import. It must not join a wider transaction through `writeTogether`.
5. It stands on a record, line, list or source row by its source ID. The record should list the widenings asked of the contract: asking a quantity, choosing a record, several rows, the right in two companies, figures of two companies.
6. `recent` and `read` become a source in `engine-sources.ts`, and `ofDocument` a known fact.
7. RULE ZERO point 11: the test on a made-up record type is owed with the entry. Without it that piece is REVISE.

## Tests owed (figures invented)

1. The stock period closed in the receiver only, ledger month open: 4 units at 5.00 are refused at the review, and both companies stay at their quantities and 0.00 on the pair accounts. Today only `closed_through` of the ledger is tested.
2. Undo against a price-difference bill: 12 units came in at 5.00, 4 were moved (20.00), and the bill says 5.90. The undo is refused while the bill stands and gives back 20.00 after its void.
3. Lost answer: 4 units moved, and the same yes again after the grant expired answers with the stored move. Owed with item 2 of the list above.
4. A movement of the same item in the receiver dated 18:00 while it is 10:00: said at the review in words. See Filed 1.
5. Costs readable in the sender only, through the gateway: no amount, no total, no entry number, and `withheld` is true.
6. Undo while the receiver holds or has booked the units: refused, nothing moved.
7. A lot past its date and goods in a damaged place: the answer that is meant, written down as a test.

## Join

- Numbers 0363 and 0364 are taken: BATCH-280 has 0363 to 0367 and BATCH-281 goes to 0377. Renumber above 0377, and make the snapshot, table count, shards 787 to 792 and `CLASSIFIED` anew.
- `stock_books_reconcile_movements` (last text 0348) and `platform.stock_difference_read` (0309) are restated whole here. BATCH-280 at 0d200c9aad and BATCH-281 at 78441c555b do not restate either, so this text is the last one. Look again if either batch moves.
- The seventeen older controls that now point at 0364 must follow the new number.
- INTERCO-BILL-1 uses `companies_taxed` from 0363. INTERCO-REPORT-1 must remove exactly the pair accounts of these moves.
- `inventory-posting-service.ts` is changed by other pieces too: keep both choices of the finish and `plannedMovements`.

## Filed

1. A movement dated ahead in the receiver passes the review and is refused at the yes with a code text. Only the sender is asked (0364:196). Nothing moves.
2. A lock wait that runs out before the halves is thrown raw, without the sentence "Nothing was moved".
3. The refusals `costSince` and `costUnknown` tell a person without the cost right that a cost was added or is missing. No amount is told.
4. `costSince` also stops an undo for a cost on another, later receipt of the same item: more careful than needed.
5. After a move and its undo, a cost added before the move can no longer be taken back, and a bill with a price difference no longer voided, because the undo is an adjustment and not a reversal. Refused in words, no wrong cent.
6. Undo of an undo, and a request key used for another ask, answer with the sentence about rights.
7. An expired lot is moved without a question, and arrives undated where the receiver keeps no dates.
8. A rental unit that is also equipment stays in the sender's asset register, as the record says.
9. The record still holds `@@GATES@@` (line 67) and "CI tier: pending full".
